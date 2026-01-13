# Panduan Instalasi Aplikasi Absensi Karyawan

Aplikasi berbasis Next.js dengan Prisma (SQLite). Ikuti panduan sesuai platform yang Anda gunakan.

## Prasyarat
- Node.js LTS (disarankan 18+ atau terbaru).
- Git (opsional, jika cloning dari repository).
- Port 3000 tersedia (default Next.js).
- File `.env` dengan variabel berikut:
  - `DATABASE_URL="file:./dev.db"` (SQLite file)
  - `JWT_SECRET="ubah-menjadi-secret-anda"`

## 1) Instalasi di Debian/Ubuntu

1. Perbarui paket dan pasang dependensi dasar:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git build-essential
```

2. Pasang Node.js LTS (via NodeSource):

```bash
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

3. Ambil kode dan masuk ke direktori proyek:

```bash
git clone <URL_REPO_ANDA> absensi-karyawan-smansa
cd absensi-karyawan-smansa
```

4. Buat file `.env` (atau sesuaikan yang sudah ada):

```bash
cp .env .env.local
nano .env.local
# Pastikan JWT_SECRET diganti nilai yang kuat
```

5. Pasang dependensi:

```bash
npm ci
# atau npm install
```

6. Jalankan migrasi database (gunakan migration yang sudah tersedia):

```bash
npx prisma migrate deploy
```

Opsional: seed data contoh (admin dan satu karyawan):

```bash
npx tsx prisma/seed.ts
```

7. Build dan jalankan:

```bash
npm run build
npm run start
# Aplikasi berjalan di http://localhost:3000
```

Catatan produksi:
- Gunakan reverse proxy (mis. Nginx) jika ingin akses melalui domain/HTTPS.
- Jalankan sebagai service (systemd) bila perlu agar otomatis start saat boot.

## 2) Instalasi di Windows

1. Unduh dan pasang Node.js LTS dari https://nodejs.org/.
2. Download/clone kode sumber, lalu buka terminal (PowerShell atau Command Prompt):

```powershell
cd absensi-karyawan-smansa
copy .env .env.local
# Edit .env.local dan ganti JWT_SECRET
```

3. Pasang dependensi:

```powershell
npm ci
# atau npm install
```

4. Migrasi database dan (opsional) seed:

```powershell
npx prisma migrate deploy
npx tsx prisma/seed.ts
```

5. Build dan jalankan:

```powershell
npm run build
npm run start
# Akses: http://localhost:3000
```

## 3) Instalasi menggunakan Docker

Opsi A: Dockerfile (build image produksi)

Buat file `Dockerfile` berikut (contoh):

```Dockerfile
FROM node:22-alpine
WORKDIR /app

# Salin file lock dan package untuk instalasi yang reproducible
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Salin sumber aplikasi
COPY . .

# Build
ENV NODE_ENV=production
RUN npm run build

# Jalankan aplikasi
EXPOSE 3000
CMD ["npm", "run", "start"]
```

Bangun image dan jalankan container dengan volume untuk database:

```bash
docker build -t absensi-smansa:latest .
mkdir -p data
# Override DATABASE_URL agar menyimpan DB di /app/data/dev.db
docker run -d \
  -p 3000:3000 \
  -e DATABASE_URL="file:./data/dev.db" \
  -e JWT_SECRET="ubah-menjadi-secret-anda" \
  -v $(pwd)/data:/app/data \
  --name absensi-smansa \
  absensi-smansa:latest
```

Jalankan migrasi di dalam container (sekali saat awal):

```bash
docker exec -it absensi-smansa npx prisma migrate deploy
# Opsional seed
docker exec -it absensi-smansa npx tsx prisma/seed.ts
```

Opsi B: docker-compose

Buat file `docker-compose.yml`:

```yaml
services:
  web:
    image: absensi-smansa:latest
    build: .
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: "file:./data/dev.db"
      JWT_SECRET: "ubah-menjadi-secret-anda"
    volumes:
      - ./data:/app/data
    restart: unless-stopped
```

Jalankan:

```bash
docker compose up -d --build
docker compose exec web npx prisma migrate deploy
# Opsional
docker compose exec web npx tsx prisma/seed.ts
```

## Tips Keamanan & Operasional
- Jangan gunakan `JWT_SECRET` default di produksi; pakai nilai kuat dan rahasia.
- Backup file SQLite (`dev.db` atau `data/dev.db`) secara berkala.
- Gunakan HTTPS di atas reverse proxy (Nginx/Caddy) untuk produksi.
- Atur variabel `workStartTime`/`workEndTime` melalui halaman Admin.

