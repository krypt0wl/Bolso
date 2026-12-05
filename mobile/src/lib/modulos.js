// Módulos do app que aparecem na aba Mais. Para um assunto novo (Tarefas, E-mails, Planilhas...), crie a tela
// em src/app/, registre o título dela em src/app/_layout.js e acrescente um item aqui, na seção certa.
export const SECOES_DE_MODULOS = [
  {
    titulo: "Finanças",
    modulos: [
      { icone: "card-outline", titulo: "Contas e cartões", rota: "/contas" },
      { icone: "repeat", titulo: "Gastos fixos", rota: "/fixos" },
      { icone: "pie-chart-outline", titulo: "Orçamentos", rota: "/orcamentos" },
      { icone: "pricetags-outline", titulo: "Preços dos produtos", rota: "/produtos" },
    ],
  },
  {
    titulo: "Integrações",
    modulos: [{ icone: "logo-google", titulo: "Integrações Google", rota: "/integracoes" }],
  },
];
