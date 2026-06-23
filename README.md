# Cisco Manager

Cisco Manager, Cisco IOS tabanli switch'leri web arayuzu uzerinden yonetmek icin hazirlanmis bir yerel yonetim uygulamasidir. Backend FastAPI, frontend React/Vite ile gelistirilmistir.

## Ozellikler

- SSH veya seri baglanti ile Cisco switch'e baglanma
- Kayitli cihazlari listeleme, ekleme, silme ve ice aktarma
- Interface durumlarini goruntuleme
- Interface acma/kapatma, aciklama, VLAN, PoE ve port-security ayarlari
- Toplu interface konfigurasyonu
- VLAN olusturma, duzenleme ve silme
- Running config goruntuleme ve config restore
- MAC/ARP, dashboard ve komsu cihaz islemleri
- Ping, hostname degistirme ve temel cihaz aksiyonlari

## Tek tikla calistirma

Windows uzerinde proje klasorundeki:

```bat
baslat.bat
```

dosyasina cift tiklayin.

Baslatici otomatik olarak:

1. Python sanal ortamini hazirlar.
2. Python bagimliliklarini kurar.
3. Frontend bagimliliklarini kurar.
4. Frontend'i production modda derler.
5. FastAPI sunucusunu baslatir.
6. Tarayicida uygulamayi acar.

Uygulama varsayilan olarak su adreste calisir:

```text
http://localhost:8000
```

Uygulamayi durdurmak icin acilan terminal penceresini kapatin.

## Gereksinimler

- Windows
- Python 3.10 veya ustu
- Node.js LTS ve npm
- Cisco cihaza erisim icin ag veya seri baglanti

Python kurulurken `Add Python to PATH` seceneginin isaretli olmasi onerilir.

## Gelistirme modunda calistirma

Backend:

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Frontend:

```powershell
npm install --prefix frontend
npm run dev --prefix frontend
```

Gelistirme modunda frontend genellikle su adreste acilir:

```text
http://localhost:5173
```

Vite proxy ayari sayesinde `/api` istekleri backend'e yonlendirilir.

## Proje yapisi

```text
backend/
  main.py            FastAPI uygulamasi ve API endpointleri
  models.py          Pydantic veri modelleri
  services.py        Cisco cihaz islemleri
  requirements.txt   Python bagimliliklari
  devices.json       Kayitli cihaz verileri

frontend/
  src/               React kaynak kodlari
  package.json       Frontend scriptleri ve bagimliliklari
  vite.config.js     Vite konfigurasyonu

baslat.bat           Tek tikla baslatma dosyasi
baslat.ps1           Baslatma otomasyonu
start.bat            baslat.bat uyumluluk kisayolu
```

## API

Backend FastAPI ile calisir. Sunucu acikken API dokumantasyonu:

```text
http://localhost:8000/docs
```

adresinden goruntulenebilir.

## Notlar

- Uygulama yerel ag/cihaz yonetimi icin tasarlanmistir.
- Cisco cihaz bilgileri `backend/devices.json` dosyasinda tutulur.
- Hassas cihaz parolalarini herkese acik repolarda paylasmayin.
- GitHub'a yuklemeden once gercek cihaz bilgilerini ve parolalari kontrol edin.
