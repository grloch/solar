# Assistente da casa: presença, bot do Telegram e avisos. Node sem dependências.
FROM node:22-alpine
# arp-scan e ping: a presença acha o celular de cada morador na rede de casa.
RUN apk add --no-cache arp-scan iputils iproute2 tzdata
WORKDIR /app
COPY *.mjs *.json ./
CMD ["node", "main.mjs"]
