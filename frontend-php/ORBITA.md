# Abertura da PirIA

O site continua em PHP. Para usar o componente React enviado, o projeto de interface fica em `frontend-php/`, com seu próprio `package.json` e o alias `@/` apontando para essa pasta. A hospedagem recebe apenas os arquivos públicos. O PHP lê o HTML já renderizado e o módulo cliente movimenta a órbita sem precisar carregar o React no navegador.

## Alterar o desenho

- `components/ui/orbit-cards-hero.tsx` contém o componente OrbitHero e seus cartões. Criar e manter `components/ui` concentra os componentes reutilizáveis no caminho que o shadcn usa para instalação e imports. O alias `@/components/ui` está em `components.json` e `tsconfig.json`.
- `demo.tsx` define os parâmetros da página. `render-hero.tsx` gera a marcação. O controlador de `components/ui/orbit-motion.ts` atende tanto a versão React como a inicialização em `orbit.ts`.
- `styles/orbit.css` importa apenas tema e utilitários do Tailwind CSS 4 para preservar os estilos existentes. O restante da página usa `public/piria/assets/guia.css`.
- Os atributos `data-open-piria` e `data-ask` usam os eventos de conversa da página. Os cartões giratórios são decorativos. Os dois cartões com fotos grandes abrem o chat e enviam a respectiva pergunta.

## Compilar e conferir

Em `frontend-php/`, com Node 24 e pnpm 11, execute os comandos abaixo. O primeiro instala as versões do React, Tailwind, Vite e TypeScript registradas no arquivo de dependências.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
php -S 127.0.0.1:8196 -t public
```

Abra [a página local](http://127.0.0.1:8196/piria/). Confira a vista inicial, o menu móvel, as duas perguntas, a interrupção do movimento com o chat aberto e a preferência por movimento reduzido. Inclua `public/piria/assets/orbit`, o personagem e as fontes no pacote. O empacotador `scripts/package-piritur-site.ps1` confere essas dependências. Preserve a configuração privada do domínio.

## Recriar o ambiente em outro projeto

A configuração deste repositório já está pronta. Para iniciar outro projeto Vite com [a CLI do shadcn](https://ui.shadcn.com/docs/installation/vite), execute `pnpm dlx shadcn@latest init --template vite` em uma pasta nova, escolha React e TypeScript e defina os aliases acima. Em uma base React preexistente, use `pnpm add -D typescript @types/react @types/react-dom tailwindcss @tailwindcss/vite`, inclua o plugin em `vite.config.ts` e importe o [Tailwind CSS](https://tailwindcss.com/docs/installation/using-vite) no arquivo de estilos. Em seguida, rode `pnpm dlx shadcn@latest init` se ainda não existir `components.json`. Para adicionar peças nessa instalação, use por exemplo `pnpm dlx shadcn@latest add button`.
