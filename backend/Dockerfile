FROM node:24-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

# Required for ZKONG auth helper (encriptar/encrypt.py)
RUN apk add --no-cache python3 py3-pip ca-certificates \
	&& python3 -m pip install --no-cache-dir --break-system-packages requests cryptography

ENV PYTHON_BIN=/usr/bin/python3

COPY . .

EXPOSE 5000

CMD ["npm", "run", "dev:container"]