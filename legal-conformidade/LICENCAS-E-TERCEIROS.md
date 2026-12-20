# Inventário de licenças e terceiros — AgroLink V20

| Item | Origem | Licença | Obrigação | Estado |
|---|---|---|---|---|
| `@supabase/supabase-js` 2.119.0 e `auth-js`, `postgrest-js`, `storage-js`, `realtime-js`, `functions-js` (mesma versão) | npm, empacotado em `js/vendor/supabase-js-2.119.0.min.js` | MIT | Manter aviso de copyright e texto da licença | ✅ `js/vendor/LICENSES-THIRD-PARTY.txt` |
| `jspdf` 4.2.1 e `fflate`, `fast-png`, `iobuffer`, `pako`, `@babel/runtime` (incluídos no bundle UMD) | npm, `js/vendor/jspdf-4.2.1.umd.min.js` | MIT (pako: MIT e Zlib) | Manter avisos | ✅ |
| `iceberg-js` 0.8.1 | dependência do SDK | MIT | idem | ✅ |
| `tslib` 2.8.1 | dependência do SDK | 0BSD | nenhuma (aviso incluído por cortesia) | ✅ |
| Tipos de letra | `system-ui` (do aparelho) | n/a | nenhuma — **não há fontes carregadas** | ✅ |
| `img/logo.png`, `logo.webp`, `logo-icon.png` | Próprios da AgroLink | Direitos reservados | ⚠️ Confirme que o autor do logótipo (você ou designer) cedeu os direitos por escrito | Por confirmar |
| Ícones/emojis (📞 ✉️ 📍 💬 ★ ✔) | Caracteres Unicode do sistema | n/a | nenhuma | ✅ |
| Código próprio (HTML/CSS/JS/SQL) | AgroLink / Moz Control Bussins | Direitos reservados | ⚠️ Confirme por escrito com a Moz Control Bussins quem detém o código (contrato de desenvolvimento) | Por confirmar |
| Google Maps (iframe) | Google | Termos do Google Maps | Só carregar com consentimento; mostrar atribuição (o próprio mapa já mostra) | ✅ |
| Supabase (serviço) | Supabase Inc. | Termos do serviço | DPA e região (ver subcontratantes) | ⚠️ |

## Como actualizar o SDK (sem CDN)
```
mkdir t && cd t && npm init -y && npm i @supabase/supabase-js@<versão> esbuild
echo 'import * as s from "@supabase/supabase-js"; window.supabase = s;' > entry.js
npx esbuild entry.js --bundle --minify --format=iife --platform=browser --target=es2019 --legal-comments=none --outfile=supabase.js
```
Copie para `js/vendor/`, actualize `index.html` e os avisos de licença (copie o `LICENSE` de cada pacote). Escolha uma versão com mais de 14 dias de publicada.

## Regras para o futuro
- Fotografias de produtos: só do próprio agricultor (Termos, cláusula 7). Não use fotos de banco de imagens sem licença que permita uso comercial e guarde o comprovativo.
- Nunca adicionar logótipos de clientes, cooperativas ou supermercados sem autorização escrita.
- Antes de adicionar qualquer biblioteca, anotar aqui a licença. Evite GPL/AGPL em código distribuído ao navegador sem aconselhamento jurídico.
