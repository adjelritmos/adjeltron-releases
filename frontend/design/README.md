# Originais das imagens do site

`logo.png` e `splash.png` em resolução completa. O site usa versões WebP leves em `public/`
(`logo.webp` 128 px de altura, `splash.webp` 840 px, `favicon.png` 64 px), geradas com:

```bash
cwebp -q 82 -m 6 -resize 840 840 design/splash.png -o public/splash.webp
cwebp -q 90 -alpha_q 90 -m 6 -resize 0 128 design/logo.png -o public/logo.webp
sips -Z 64 design/logo.png --out public/favicon.png
```

## Ícone arredondado

`logo-rounded.png` (1024 px, cantos arredondados) é a fonte do `public/logo.webp` (128 px) e do
`public/favicon.png` (64 px). `app-icon.png` é a mesma imagem com margem de ~10% (como os ícones do
macOS) e gera os ícones da app desktop:

```bash
cd ../desktop && npx tauri icon ../frontend/design/app-icon.png && rm -rf src-tauri/icons/android src-tauri/icons/ios
```
