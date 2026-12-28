#!/usr/bin/env bash
set -e

echo "==> [1/4] A atualizar sistema e instalar dependencias base..."
sudo apt-get update -y
sudo apt-get install -y curl git build-essential python3

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  echo "==> [2/4] A instalar Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> [3/4] A instalar PM2..."
  sudo npm install -g pm2
fi

echo "==> [4/4] A preparar o MopaB em $HOME/MopaB..."
if [ -d "$HOME/MopaB/.git" ]; then
  cd "$HOME/MopaB"
  git pull
else
  git clone https://github.com/ChainsPT/MopaB.git "$HOME/MopaB"
  cd "$HOME/MopaB"
fi

npm install --omit=dev

if [ -f ".env" ]; then
  pm2 delete mopab >/dev/null 2>&1 || true
  pm2 start ecosystem.config.cjs
  pm2 save
  echo ""
  echo "MopaB online em 24/7!"
  echo "Corre pm2 startup e executa o comando sudo que aparecer para ativar arranque apos reboot."
else
  echo ""
  echo "Instalacao concluida! Falta apenas copiar o .env para $HOME/MopaB"
fi
