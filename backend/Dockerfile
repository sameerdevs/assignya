FROM node:20-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

ENV PORT=4100
EXPOSE 4100

CMD ["sh", "-c", "npm run migrate && npm run start"]
