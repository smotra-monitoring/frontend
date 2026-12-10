# Build stage: compile TypeScript into public/dist
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.build.json ./
COPY src ./src
COPY public ./public

RUN npm run build

# Runtime stage: serve static assets with Nginx as non-root (UID 101, port 8080, temp files and pid in /tmp)
FROM nginxinc/nginx-unprivileged:alpine

COPY --from=build /app/public /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
