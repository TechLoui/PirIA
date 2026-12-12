FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NAGABOT_HOST=0.0.0.0 NAGABOT_PORT=8093 NAGABOT_DEMO=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
COPY frontend-php/public/testar ./frontend-php/public/testar
COPY data/pirenopolis ./data/pirenopolis
COPY data/piritur-prospects-initial.json ./data/piritur-prospects-initial.json
EXPOSE 8093
CMD ["node", "src/nagabot/start.js"]
