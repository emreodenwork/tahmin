"use client";

export default function Logout() {
  return (
    <button
      className="navbtn"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
        window.location.href = "/giris";
      }}
    >
      Çıkış
    </button>
  );
}
