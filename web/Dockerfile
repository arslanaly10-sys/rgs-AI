FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
EXPOSE 3000
# Creates tables, loads fresh demo data, then serves the app.
CMD ["sh", "-c", "npx prisma db push --skip-generate && npx prisma db seed && npm start"]
