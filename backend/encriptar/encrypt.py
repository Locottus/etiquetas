import argparse
import base64
import json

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


def login_to_service(account="aldana", password="aldana@0916", base_url="https://esl-eu.zkong.com", language="en"):
    public_key_url = f"{base_url}/zk/user/getErpPublicKey"
    headers = {"Language": language}

    public_key_response = requests.get(public_key_url, headers=headers, timeout=20)
    public_key_response.raise_for_status()
    public_key_payload = public_key_response.json()

    if not public_key_payload.get("success"):
        raise RuntimeError(public_key_payload.get("message", "No se pudo obtener la clave publica"))

    public_key = public_key_payload["data"]

    login_url = f"{base_url}/zk/user/login"
    login_headers = {
        "Language": language,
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


def parse_args():
    parser = argparse.ArgumentParser(description="Authenticate against ZKONG using the existing Python helper")
    parser.add_argument("--account", required=True)
    parser.add_argument("--password", required=True)
    parser.add_argument("--base-url", default="https://esl-eu.zkong.com")
    parser.add_argument("--language", default="en")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    result = login_to_service(account=args.account, password=args.password, base_url=args.base_url, language=args.language)
    print(json.dumps(result))
