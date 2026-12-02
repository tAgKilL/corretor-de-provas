# Corretor de Provas

Aplicativo web instalável que corrige folhas-resposta pela câmera, sem internet. Um só código para Android, iPhone, Windows e Linux.

**Abrir e instalar:** https://tagkill.github.io/corretor-de-provas/
- Android, Windows e Linux (Chrome ou Edge): menu → Instalar aplicativo.
- iPhone e iPad (Safari): Compartilhar → Adicionar à Tela de Início.

**Uso:** abra o pacote da prova (`pacote-*.json`, gerado pela skill provas-anti-ia), fotografe as folhas, confira as dúvidas e exporte as notas em CSV.
As bolhas do professor (0, ½, 1) são marcadas na folha antes da foto. Objetivas são corrigidas sozinhas.

**Privacidade:** nada sai do aparelho. Fotos não são guardadas. O relatório exportado tem só médias por turma.

**Testes:** `npm test` (Node 20+). As folhas em `testes/` são sintéticas, com nomes fictícios.
Leitor de QR: [jsQR](https://github.com/cozmo/jsQR), licença Apache 2.0 em `vendor/`.
