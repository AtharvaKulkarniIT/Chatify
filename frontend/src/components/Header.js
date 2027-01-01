import React from "react";
import "../App.css";

const Header = () => {
  return (
    <header className="head">
      <img
        className="icon"
        src={`${process.env.PUBLIC_URL}/logo.png`}
        alt=""
      />
      <h1>Chatify</h1>
    </header>
  );
};

export default Header;