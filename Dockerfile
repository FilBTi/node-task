# syntax=docker/dockerfile:1
FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY tsconfig.json prisma.config.ts ./
COPY src ./src

RUN npx prisma contract emit

USER node

ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
