# Card-ACK — Carteira de QR Codes & Cartão Digital no Relógio

Carteira de QR Codes 100% offline + Cartão de Visita Digital (`/bio`) desenvolvida para o **Samsung Galaxy Watch Active 2 (SM-R820 / Tizen 5.5, 360×360 AMOLED)** e qualquer navegador, com identidade visual **Shield-ACK** (*Conhecimento que protege*).

## Modos de Uso

- **Modo Relógio** (`<= 440px` ou `?watch=1`): interface circular 360×360 com QR Code de alto contraste inscrito com segurança na tela redonda.
  - **Coroa giratória**, **arrastar (swipe)** ou botões **`<` / `>`**: troca de cartão.
  - **Toque no QR Code**: amplia em tela cheia branca (`232×232`) para leitura rápida pela câmera.
  - **Toque no rodapé**: abre a lista rápida de cartões.
- **Modo Editor (PC / Celular)** (`> 440px` ou `?edit=1`): adicione, edite, reordene ou remova cartões (PIX EMV, vCard, WhatsApp, Wi-Fi, Links/Redes) com preview interativo do relógio em tempo real e sincronização via link `#w=`.
- **Cartão Digital (`/bio` ou `bio.html`)**: página estilo Linktree/Blinq da **Shield-ACK** com botão de **1 toque para salvar contato (`.vcf`)**, WhatsApp direto e todos os links da empresa e pessoais.

## Cartões Pré-Cadastrados

1. **Contato (vCard)** — Luiz Romualdo · Shield-ACK (`contato@shield-ack.com.br`, WhatsApp, site)
2. **Shield-ACK** — `https://shield-ack.com.br/`
3. **Cartão / Bio** — `/bio` (todos os links + salvar contato)
4. **WhatsApp** — `+55 14 99791-1918` com mensagem inicial pronta
5. **LinkedIn** — `luizhenrique51987`
6. **Instagram Shield** — `@shield_ack`
7. **YouTube Shield** — `@Shield-Ack`
8. **GitHub** — `lorocks51987`
9. **Instagram Pessoal** — `@luiz.henrique51987`
10. **Currículo Lattes** — CNPq
11. **PIX** — Chave aleatória (EMV BR Code padrão Banco Central com CRC16)
12. **Wi-Fi** — `Way_Valeria_5G` (senha mantida apenas localmente via `.env`, nunca exposta no repositório/Vercel)

## Instalação Offline no Galaxy Watch Active 2

1. Configure `WATCH_MAC` e `WIFI_PASSWORD` em `.env` (arquivo ignorado pelo Git).
2. Execute `instalar_card.bat` (ou `python instalar_card.py`).
3. O script empacota `index.html` + `qr.js` em um único arquivo standalone, envia para o relógio via SDB e abre automaticamente no Samsung Internet.
4. No relógio, toque em **`⋮` → Adicionar aos Favoritos** para abrir sempre sem internet.

## Deploy na Vercel (PWA + `/bio` Online)

1. Suba esta pasta para um repositório no GitHub.
2. Importe o repositório na [Vercel](https://vercel.com) (framework: *Other*, sem build command).
3. O `sw.js` faz cache offline automático no relógio após o primeiro acesso, e o endpoint `/bio` fica pronto para o QR Code de cartão digital.
