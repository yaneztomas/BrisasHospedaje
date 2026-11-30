FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/

RUN npm ci -w client

COPY client/ ./client/

ARG VITE_API_BASE_URL=/api
ARG VITE_USE_MOCKS=false
ARG VITE_ALLOW_LOCAL_FALLBACK=false
ARG VITE_WHATSAPP_NUMBER=56962505955

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_USE_MOCKS=$VITE_USE_MOCKS \
    VITE_ALLOW_LOCAL_FALLBACK=$VITE_ALLOW_LOCAL_FALLBACK \
    VITE_WHATSAPP_NUMBER=$VITE_WHATSAPP_NUMBER

RUN npm run build -w client

FROM nginx:1.27-alpine

COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/client/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
