import base64
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer

import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import padding


def encrypt_by_public_key(public_key, password):
    key_bytes = base64.b64decode(public_key)
    public_key = serialization.load_der_public_key(key_bytes)

    encrypted_bytes = public_key.encrypt(
        password.encode("utf-8"),
        padding.PKCS1v15()
    )

    return base64.b64encode(encrypted_bytes).decode("utf-8")


def login_to_service(account="aldana", password="aldana@0916"):
    public_key_url = "http://esl-eu.zkong.com/zk/user/getErpPublicKey"
    headers = {"Language": "en"}

    public_key_response = requests.get(public_key_url, headers=headers, timeout=20)
    public_key_response.raise_for_status()
    public_key_payload = public_key_response.json()

    if not public_key_payload.get("success"):
        raise RuntimeError(public_key_payload.get("message", "No se pudo obtener la clave pública"))

    public_key = public_key_payload["data"]

    login_url = "http://esl-eu.zkong.com/zk/user/login"
    login_headers = {
        "Language": "en",
        "Content-Type": "application/json"
    }

    data = {
        "account": account,
        "loginType": 3,
        "password": encrypt_by_public_key(public_key, password)
    }

    login_response = requests.post(login_url, headers=login_headers, json=data, timeout=20)
    login_response.raise_for_status()
    return login_response.json()


class LoginHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            response_payload = login_to_service()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(response_payload).encode("utf-8"))
        except Exception as exc:
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(exc)}).encode("utf-8"))

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    server = HTTPServer((host, port), LoginHandler)
    print(f"Servidor escuchando en http://{host}:{port}")
    server.serve_forever()