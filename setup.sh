#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Career OS — Quick Start
# Run: chmod +x setup.sh && ./setup.sh
# ─────────────────────────────────────────────────────────────────────────────
set -e

GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo -e "${CYAN}╔══════════════════════════════════════╗${NC}"
echo -e "${CYAN}║        Career OS — Setup             ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════╝${NC}"
echo ""

# Check Node
if ! command -v node &> /dev/null; then
  echo -e "${RED}✗ Node.js not found. Install v20+ from https://nodejs.org${NC}"
  exit 1
fi
NODE_VER=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VER" -lt 18 ]; then
  echo -e "${RED}✗ Node.js v18+ required. Found $(node -v)${NC}"
  exit 1
fi
echo -e "${GREEN}✓ Node.js $(node -v)${NC}"

# Check psql
if ! command -v psql &> /dev/null; then
  echo -e "${YELLOW}⚠ psql not found — make sure PostgreSQL is running and DATABASE_URL is set${NC}"
else
  echo -e "${GREEN}✓ PostgreSQL found${NC}"
fi

# Create backend .env if missing
if [ ! -f backend/.env ]; then
  cp backend/.env.example backend/.env
  echo -e "${YELLOW}⚠ Created backend/.env from example — fill in your keys!${NC}"
  echo ""
  echo -e "  Required keys:"
  echo -e "    DATABASE_URL      — postgres connection string"
  echo -e "    ANTHROPIC_API_KEY — from console.anthropic.com"
  echo -e "    RAPIDAPI_KEY      — from rapidapi.com"
  echo ""
else
  echo -e "${GREEN}✓ backend/.env exists${NC}"
fi

# Create frontend .env.local if missing
if [ ! -f frontend/.env.local ]; then
  echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > frontend/.env.local
  echo -e "${GREEN}✓ Created frontend/.env.local${NC}"
else
  echo -e "${GREEN}✓ frontend/.env.local exists${NC}"
fi

# Install dependencies
echo ""
echo -e "${CYAN}Installing dependencies...${NC}"
npm install
echo -e "${GREEN}✓ Dependencies installed${NC}"

# Run migrations
echo ""
echo -e "${CYAN}Running database migrations...${NC}"
if npm run db:migrate 2>/dev/null; then
  echo -e "${GREEN}✓ Migrations complete${NC}"
  echo ""
  echo -e "${CYAN}Seeding database...${NC}"
  if npm run db:seed 2>/dev/null; then
    echo -e "${GREEN}✓ Seed complete${NC}"
  fi
else
  echo -e "${YELLOW}⚠ Migrations failed — check your DATABASE_URL in backend/.env${NC}"
fi

echo ""
echo -e "${GREEN}╔══════════════════════════════════════╗${NC}"
echo -e "${GREEN}║  Setup complete! Run: npm run dev    ║${NC}"
echo -e "${GREEN}╚══════════════════════════════════════╝${NC}"
echo ""
echo -e "  Frontend → ${CYAN}http://localhost:3000${NC}"
echo -e "  Backend  → ${CYAN}http://localhost:4000${NC}"
echo -e "  Health   → ${CYAN}http://localhost:4000/health${NC}"
echo ""
