FROM python:3.10-slim

WORKDIR /app

COPY encrypt.py /app/encrypt.py

RUN pip install --no-cache-dir requests cryptography

EXPOSE 8000

CMD ["python", "/app/encrypt.py"]
