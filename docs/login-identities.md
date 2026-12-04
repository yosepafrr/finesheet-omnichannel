# Login Google dan Nomor HP

Email tetap wajib. Nomor HP hanya menjadi identifier alternatif untuk password
yang sama setelah OTP WhatsApp berhasil diverifikasi. Ini bukan login OTP dan
bukan 2FA. Google ditautkan berdasarkan subject ID, bukan kecocokan email saja.

## Google

1. Buat OAuth client bertipe Web application di Google Cloud / Google Auth Platform.
2. Lengkapi branding, domain Finesheet, homepage, Privacy Policy, dan Terms.
3. Daftarkan redirect URI persis sesuai lingkungan:
   - Lokal: `http://localhost:8000/auth/google/callback`
   - Produksi: `https://finesheet.id/auth/google/callback`
4. Isi variabel server, jangan commit nilai rahasianya:

```dotenv
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://finesheet.id/auth/google/callback
```

Gunakan client lokal/produksi terpisah bila memungkinkan. Pada mode pengujian
Google, tambahkan akun penguji di pengaturan audience. Scope hanya
`openid profile email`; tidak meminta akses Gmail, Drive, atau data marketplace.

Jika email Google sudah ada di Finesheet, pengguna harus login dengan akun lama
dan menautkan Google dari Profil. Akun baru dari Google mendapatkan email wajib
dan password login dinonaktifkan sampai pemilik membuat password melalui Profil
setelah verifikasi Google yang masih baru, atau melalui pemulihan password.
Google tidak dapat dilepas sebelum password lokal tersedia.

Di lokal, gunakan host yang sama dengan callback: buka
`http://localhost:8000/#/login`, bukan mencampur `127.0.0.1` dan `localhost`.
Awal login dari alias lokal diarahkan ke host callback sebelum state dibuat.
Penautan dari Profil harus dimulai pada host callback sambil login di sana.
Koneksi Google di Windows menggunakan native CA trust store jika tersedia,
dengan verifikasi TLS tetap aktif. Linux tetap memakai CA sistem bawaan.

## WhatsApp OTP

Gunakan WhatsApp Business Platform Cloud API resmi, bukan gateway WhatsApp Web.
Diperlukan akun bisnis, sender phone number ID, access token yang sesuai, dan
template kategori AUTHENTICATION dengan tombol COPY_CODE yang sudah disetujui.
Kode dikirim sebagai parameter BODY dan parameter tombol URL index 0.

```dotenv
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_OTP_TEMPLATE=
WHATSAPP_OTP_LANGUAGE=id
WHATSAPP_API_VERSION=v23.0
```

Sesuaikan versi API dan bahasa dengan konfigurasi Meta yang aktif. Pengiriman
dapat dikenai biaya oleh Meta. Tanpa kredensial lengkap, penautan nomor HP
dinonaktifkan; aplikasi tidak menganggap nomor sudah diverifikasi.

OTP berlaku 10 menit setelah pengiriman diterima provider, maksimal 5 percobaan,
dan sekali pakai. Kirim ulang menggantikan challenge sebelumnya. Ada cooldown
60 detik serta batas per jam per pengguna dan tujuan. Token disimpan sebagai
hash; payload job dienkripsi. Kegagalan pengiriman terlihat pada status profil.

## Email dan Keamanan

Email lama tetap aktif sampai alamat baru dikonfirmasi melalui tautan sekali
pakai dari email. Buka tautan sambil login ke akun owner yang meminta perubahan,
lalu tekan Konfirmasi email. Perubahan membatalkan reset token alamat lama/baru.
Untuk akun lama, status belum diverifikasi tidak memblokir akses yang sudah ada.

Penautan/perubahan/pelepasan metode login memerlukan password aktif. Untuk akun
Google tanpa password, diperlukan verifikasi ulang Google yang masih baru.
Operator tidak dapat mengubah metode login, dan login Google tidak menghapus
pembatasan profil operator pada perangkat.

## Deployment

```bash
composer install --no-dev --optimize-autoloader
php artisan migrate --force
npm run build
php artisan optimize:clear
php artisan optimize
php artisan queue:restart
```

Jalankan Artisan sebagai user runtime yang benar di VPS. Worker `default` harus
aktif untuk email dan OTP. Tidak perlu worker tambahan. SMTP tetap menggunakan
konfigurasi email yang sudah ada. Lokal: `php artisan queue:work --queue=default`.

## Pengujian

```bash
php artisan test tests/Feature/Auth tests/Feature/AccessProfileTest.php
```

Tes menggunakan mock Google, mail, dan WhatsApp; tidak mengirim OTP/email nyata.
Pengujian live membutuhkan konfigurasi penyedia dan akun penguji yang sah.

Referensi:
- https://laravel.com/docs/12.x/socialite
- https://developers.google.com/identity/openid-connect/openid-connect
- https://developers.facebook.com/docs/whatsapp/cloud-api/
