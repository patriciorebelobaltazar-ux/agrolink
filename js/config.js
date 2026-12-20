/* AgroLink Moçambique: dados do site (editar aqui).
   Os campos vazios ("") não aparecem no site. NÃO inventar dados: preencher só com informação oficial. */
"use strict";
const SITE = {
  name: "AgroLink Moçambique",
  year: new Date().getFullYear(),
  updated: "dezembro de 2026",
  termsVersion: "2.0", // subir quando os Termos mudarem de forma relevante (e usar admin_set_setting; a migração V20 já define 2.0)
  privacyVersion: "1.0",
  email: "",        // ex.: "geral@o-seu-dominio.co.mz"
  privacyEmail: "", // e-mail para pedidos de privacidade e direitos de autor (se vazio, usa o e-mail geral)
  phone: "",        // ex.: "+258 84 000 0000"
  whatsapp: "",     // só dígitos com indicativo, ex.: "258840000000"
  address: "",      // morada oficial da empresa
  hours: "",        // ex.: "Segunda a sexta, 8h–17h"
  legalEntity: "",  // designação legal e NUIT da empresa responsável (preencher; aparece na Política de Privacidade)
  mapQuery: "Moçambique", // texto para o mapa; use a morada quando existir
  fees: { agricultor: 200, comprador: 300 }, // MT por mês (manter igual a app_settings)

  /* Prazos de conservação de dados (meses). PROPOSTA a validar com contabilista/advogado antes de publicar.
     A mesma tabela é mostrada na Política de Privacidade e usada na migração SQL (purge_expired_data). */
  retention: {
    accountAfterClosureMonths: 12,    // dados da conta depois de encerrada (excepto o que a lei obriga a guardar)
    inactiveAccountMonths: 24,        // conta sem actividade: aviso por e-mail e eliminação/anonimização
    financialRecordsYears: 10,        // comprovativos e registos de pagamentos/cotações (a confirmar com contabilista)
    identityDocsMonthsAfterVerify: 6, // documento de identificação, depois de a verificação estar concluída
    supportTicketsMonths: 24,
    notificationsMonths: 12,
    dataRequestsYears: 3              // histórico de pedidos de acesso/eliminação (prova de resposta)
  },

  /* Lista pública de subcontratantes (suboperadores). Manter igual a legal-conformidade/SUBOPERADORES-E-CONTRATOS.md.
     Campos marcados "A confirmar" devem ser preenchidos com os dados reais do projecto antes de publicar. */
  subprocessors: [
    { name: "Supabase Inc.", purpose: "Base de dados, autenticação, armazenamento de ficheiros (fotografias, documentos, comprovativos) e funções de servidor", data: "Todos os dados da conta e da plataforma", location: "Região do projecto Supabase: A confirmar (ver painel do projecto)", link: "https://supabase.com/privacy" },
    { name: "Alojamento do site (hospedagem)", purpose: "Disponibilizar as páginas do site", data: "Endereço IP e registos técnicos de acesso", location: "A confirmar (indicar o fornecedor escolhido)", link: "" },
    { name: "Google LLC (Google Maps)", purpose: "Mapa incorporado na página «Contactos e localização» — só é carregado se o utilizador aceitar", data: "Endereço IP e dados do navegador, apenas quando o mapa é carregado", location: "Estados Unidos e outras regiões (Google)", link: "https://policies.google.com/privacy", optional: true },
    { name: "Moz Control Bussins", purpose: "Parceiro tecnológico: desenvolvimento e manutenção da plataforma", data: "Acesso técnico limitado, quando necessário para manutenção", location: "A confirmar", link: "" }
  ]
};
