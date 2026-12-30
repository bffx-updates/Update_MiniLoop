# BFX MiniLoop: atualizador de firmware

Página que grava o firmware do MiniLoop (ESP32-S3) pelo cabo USB, no Chrome ou no Edge, e os arquivos da versão publicada.

- **Atualizar:** <https://bffx-updates.github.io/Update_MiniLoop/>
- **Pelo Wi-Fi, sem computador:** baixe `bin/firmware.bin`, entre no Wi-Fi do MiniLoop, abra `192.168.4.1` e use Sistema.

| Arquivo | O que é |
|---|---|
| `version.json` | versão publicada, novidades, endereços e SHA-256 dos arquivos |
| `bin/firmware.bin` | o programa (endereço `0x10000`) |
| `bin/bootloader.bin`, `bin/partitions.bin`, `bin/boot_app0.bin` | só para placa nova (`0x0`, `0x8000`, `0xe000`) |

A atualização mantém presets e ajustes. A página confere a placa antes de gravar e recusa a controladora e o USB Host da BFMiDi.

Os arquivos são gerados no projeto do MiniLoop; não edite aqui.
