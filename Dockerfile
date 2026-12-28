# syntax=docker/dockerfile:1
#
# Image chạy server Fitsy (API + web đã build). Hai tầng:
#   build:   cài toàn bộ thư viện, build web (dist/) và server (dist-server/).
#   runtime: chỉ cài thư viện server (dependencies), chép kết quả build sang.
# Thư viện chỉ dùng cho giao diện web (react, lucide-react…) nằm ở devDependencies
# và đã được Vite gói vào dist/, nên không có trong image chạy.
#
# Build:  docker build -t fitsy .
# Chạy:   docker run --env-file .env -p 8787:8787 fitsy
# Production cần PERSISTENCE_BACKEND=postgres, AUTH_BACKEND=supabase, IMAGE_STORAGE=r2

ARG NODE_VERSION=26

FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
ENV CI=true

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --include=dev --ignore-scripts
COPY tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.server.json vite.config.ts \
  postcss.config.js tailwind.config.ts index.html ./
COPY scripts ./scripts
COPY public ./public
COPY src ./src
COPY server ./server
# VITE_* được nhúng vào bundle lúc build (vd. VITE_SENTRY_DSN); bỏ trống thì tắt.
ARG VITE_SENTRY_DSN=""
ENV VITE_SENTRY_DSN=${VITE_SENTRY_DSN}
RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=8787 \
  MALLOC_ARENA_MAX=2 \
  SHARP_CONCURRENCY=1

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --omit=dev --ignore-scripts
RUN node -e "new (require('better-sqlite3'))(':memory:').close(); require('sharp')"
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY supabase/migrations ./supabase/migrations
COPY server/photo-check/face_detection_yunet_2023mar.onnx ./server/photo-check/
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/index.js"]
