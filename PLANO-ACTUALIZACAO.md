# AgroLink: plano da actualização geral (especificação recebida em 09/11/2026)

## Auditoria (feita sobre os ficheiros do projecto; a base real só pode ser vista por si, ver `supabase/00-DIAGNOSTICO...`)
| Área da especificação | Estado actual |
|---|---|
| Nomes dos menus (Produtos disponíveis, Campo dos agricultores e compradores, Minha conta) | **Feito (fase B)**; «Prémios» e «Transporte e logística» só aparecem quando existirem (fases E e F) |
| Minha conta com Sair no fim + confirmação | **Feito** (nesta entrega) |
| Perfil, foto, documento B.I., mostrar contacto | Feito |
| Publicar produtos com fotos / moderação | Feito (rejeição ainda sem motivo visível ao agricultor) |
| Cotações: pedir a partir do produto, responder, estados | **Feito (fase B)**: pedir, responder, negociar, aceitar, concluir |
| Avaliações bilaterais | **Feito** (0700 + interface); depende de cotações concluídas |
| Mensalidades 200/300 MT | Parcial: `subscriptions` + `admin_register_payment` (registo manual do admin). Falta o fluxo do utilizador (M-Pesa/e-Mola, comprovativo, 30 dias, estados) |
| Estados da conta (por validar / aprovada / suspensa) | Parcial: só `ativo` e `suspenso` |
| Termos com versão e aceitação registada | **Feito (fase B)** |
| Programa de prémios (4 níveis) | Por fazer: não existe registo de vendas confirmadas |
| Transporte e logística (parceiros) | Por fazer |
| Painel do administrador (dashboard, relatórios, exportar PDF/Excel, comunicados) | Parcial: moderação de produtos, utilizadores, selo, avaliações, `admin_stats()` |
| Auditoria | Feito (`audit_logs`); falta o ecrã de consulta |

## Pontos que precisam da sua decisão antes de implementar
1. **Venda confirmada (prémios):** hoje as cotações não guardam o valor acordado. Proposta: ao concluir, o servidor calcula o total com preço x quantidade dos itens e o administrador confirma; só então conta para os níveis. Concorda?
2. **Conta "por validar":** novas contas ficam sem acesso até o administrador as aprovar (as actuais ficam aprovadas). Concorda?
3. **Mensalidades:** criar tabela nova de pagamentos (com comprovativo, referência única e validade de 30 dias) e deixar `subscriptions` como histórico antigo, em vez de duplicar. Concorda?
4. **Um só administrador:** impedir por regra da base de dados que exista um segundo. Concorda?

## Fases e migrações previstas (cada uma com SQL, ficheiros completos e testes)
- B: menus novos, Minha conta completa, "Solicitar cotação" no produto, aceitação de termos por versão (0800)
- C: pagamentos e mensalidades (0900)
- D: aprovação de contas e notificações automáticas (1000)
- E: prémios e vendas confirmadas (1100)
- F: parceiros de transporte (1200)
- G: dashboard, relatórios, PDF/Excel, comunicados, ecrã de auditoria

## Configurações que o administrador terá de preencher
Números oficiais M-Pesa e e-Mola, contactos e morada da empresa (`js/config.js`), valores das mensalidades, parceiros de logística, IVA. Nada disto foi inventado.

## Decisões confirmadas em 09/11/2026
Vendas confirmadas calculadas no servidor e validadas pelo administrador; contas novas «por validar»; tabela nova de pagamentos; um só administrador (regra criada na 0800).
