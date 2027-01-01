import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import Header from "./Header";
import "../App.css";
import { FaPaperPlane } from "react-icons/fa";
import SocketIOClient from "socket.io-client";
import forge from "node-forge";

const ChatPage = () => {
  const [username, setUsername] = useState("");
  const [message, setMessage] = useState("");
  const [chats, setChats] = useState([]);
  const [socket, setSocket] = useState(null);
  const [aesKey, setAesKey] = useState(null);
  const [encryptionReady, setEncryptionReady] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const chatEndRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    let activeSocket;
    let cancelled = false;

    const connect = async () => {
      try {
        const response = await fetch("/api/me");
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!response.ok) throw new Error("Unable to verify your account.");

        const account = await response.json();
        if (cancelled) return;
        setUsername(account.username);

        const newSocket = SocketIOClient();
        activeSocket = newSocket;
        setSocket(newSocket);

        newSocket.on("server-public-key", (serverPublicKeyPem) => {
          try {
            const newAesKey = forge.random.getBytesSync(32);
            const serverPublicKey = forge.pki.publicKeyFromPem(
              serverPublicKeyPem,
            );
            const encryptedAesKey = forge.util.encode64(
              serverPublicKey.encrypt(newAesKey, "RSA-OAEP"),
            );
            setAesKey(newAesKey);
            newSocket.emit("client-aes-key", encryptedAesKey);
          } catch (error) {
            console.error("Secure connection setup failed:", error);
            setConnectionError("Could not establish a secure connection.");
            newSocket.close();
          }
        });

        newSocket.on("encryption-ready", () => setEncryptionReady(true));
        newSocket.on("connect_error", (error) => {
          if (error.message === "Authentication required.") {
            navigate("/", { replace: true });
            return;
          }
          console.error("Chat connection failed:", error);
          setConnectionError("Could not connect to the chat server.");
        });

        newSocket.on("chat", (data) => {
          setAesKey((currentAesKey) => {
            if (!currentAesKey) return currentAesKey;
            try {
              const iv = forge.util.decode64(data.iv);
              const encrypted = forge.util.decode64(data.message);
              const decipher = forge.cipher.createDecipher(
                "AES-CBC",
                currentAesKey,
              );
              decipher.start({ iv });
              decipher.update(forge.util.createBuffer(encrypted));
              if (!decipher.finish()) {
                throw new Error("Message decryption failed.");
              }
              setChats((previousChats) => [
                ...previousChats,
                { sender: data.sender, message: decipher.output.toString() },
              ]);
            } catch (error) {
              console.error("Failed to decrypt message:", error);
              setConnectionError("A chat message could not be decrypted.");
            }
            return currentAesKey;
          });
        });
      } catch (error) {
        if (!cancelled) {
          console.error("Chat initialization failed:", error);
          setConnectionError("Could not verify your account. Please try again.");
        }
      }
    };

    connect();
    return () => {
      cancelled = true;
      activeSocket?.close();
    };
  }, [navigate]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chats]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!message.trim() || !socket || !aesKey || !encryptionReady) return;

    const iv = forge.random.getBytesSync(16);
    const cipher = forge.cipher.createCipher("AES-CBC", aesKey);
    cipher.start({ iv });
    cipher.update(forge.util.createBuffer(message, "utf8"));
    cipher.finish();

    socket.emit("chat", {
      message: forge.util.encode64(cipher.output.getBytes()),
      iv: forge.util.encode64(iv),
    });
    setMessage("");
  };

  const handleLogout = async () => {
    try {
      const response = await fetch("/api/logout", { method: "POST" });
      if (!response.ok) throw new Error("Failed to end your session.");
      socket?.close();
      navigate("/", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
      setConnectionError("Could not log out. Please try again.");
    }
  };

  return (
    <main className="chat-page">
      <div className="chat-topbar">
        <Header />
        <div className="account-controls">
          <span className="signed-in-user">{username}</span>
          <button type="button" className="logout-button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </div>
      {connectionError ? (
        <p className="encryption-status form-error" role="alert">
          {connectionError}
        </p>
      ) : !encryptionReady ? (
        <p className="encryption-status" role="status">
          {username ? "Establishing secure connection..." : "Checking your account..."}
        </p>
      ) : null}
      <div className="chat-container" aria-live="polite">
        {chats.map((chat, index) => (
          <div
            key={index}
            className={chat.sender === username ? "my-chat" : "notmy-chat"}
          >
            <p>
              <span className="user">
                {chat.sender === username ? `You: ${username}` : chat.sender}
              </span>
              <span className="msg">{chat.message}</span>
            </p>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>
      <div className="chatbox-container">
        <div className="chatbox">
          <form onSubmit={handleSubmit} aria-label="Send a message">
            <input
              type="text"
              aria-label="Message"
              placeholder={
                encryptionReady
                  ? "Enter a new message"
                  : "Waiting for secure connection..."
              }
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              disabled={!encryptionReady}
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!encryptionReady}
            >
              <FaPaperPlane />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
};

export default ChatPage;
