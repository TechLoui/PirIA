# Favicon e acesso do PiriTur

Conferência em 10/12/2026.

- Painel público: https://piritur.com.br/painel/.
- Administrador geral: `naga@nagasistemas.com`. Consulta ao Firebase `fut-ia-97aeb` confirmou conta habilitada e perfil ativo com papel `superadmin`. Nenhuma senha foi consultada, alterada ou enviada.
- O usuário publicou os 193 arquivos do pacote na raiz `public_html` de `piritur.com.br` pela Hostinger. O navegador confirmou o resultado do upload.
- HTTP 200 e bytes idênticos ao novo ícone confirmados em `/assets/piritur/brand/favicon.png` e `/painel/assets/brand/favicon.png`. O `/favicon.ico` também responde HTTP 200.
- SHA-256 do PNG de 32 px: `92b5abdf1c05c40dd89cf288048faa0f6151e9a58825a026704eec3624bf5ed0`.
- O desenho é a Matriz em creme, com telhados terracota, sobre verde escuro. A identidade da PirIA permanece no site próprio da assistente.
- O HTML atualmente publicado do painel usa `/painel/assets/brand/favicon.png` sem parâmetro de versão. O pacote seguinte, `PiriTur-Site-Hostinger-v28.zip`, já inclui `?v=piritur-matriz-1` no painel para evitar cache antigo em novas publicações. Não confundir esse ajuste preparado com uma alteração já salva no editor da Hostinger.
- Navegadores que preservem a imagem anterior podem precisar de atualização forçada ou reabertura da aba.

O pacote PHP não contém o backend Node. Publicar a Hostinger não implanta automaticamente as novas funções de fotos, localização e rotas do WhatsApp, documentadas em [PIRIA-WHATSAPP-MIDIA-E-ROTAS.md](PIRIA-WHATSAPP-MIDIA-E-ROTAS.md).
