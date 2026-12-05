// Ferramentas do assistente do chat. A IA escolhe qual chamar; quem executa é este código, sempre com o
// usuário logado. Consultar e criar acontecem na hora; editar e apagar só registram uma proposta, que o
// usuário confirma num botão do app (rotas/conversa.js). Cada ferramenta devolve um texto para a IA ler.
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { executarAgora, lancamentosDoUsuario, proporAcao, LIMITE_EM_LOTE } from "./acoes.js";
import { reais } from "./analise.js";
import { criarLembrete, sincronizarFixos } from "./agenda.js";
import { assinaturasDetectadas, statusOrcamentos } from "./assistente.js";
import { recusarRepetido, tipoPadrao } from "./documentos.js";
import { dataDoDia } from "./importacao.js";
import { processarDocumento } from "./processador.js";
import { hojeISO, normalizarEstabelecimento, semAcentos } from "./texto.js";

const iso = (data) => data.toISOString().slice(0, 10);
const mesAtualISO = () => hojeISO().slice(0, 7);
const diaMes = (data) => `${iso(data).slice(8, 10)}/${iso(data).slice(5, 7)}`;
const comparavel = (texto) => semAcentos(String(texto ?? "").toLowerCase().trim());
const TIPOS_CONTA = { CREDITO: "cartão de crédito", CORRENTE: "conta corrente", POUPANCA: "poupança", DINHEIRO: "dinheiro" };

// "Uber · 17/10 · R$ 23,15"
export const linhaLancamento = (t) => `${t.descricao} · ${diaMes(t.data)} · ${reais(Number(t.valor))}`;

// Erro que a IA lê e corrige (nome de categoria errado, id que não existe...)
class ErroDeUso extends Error {}

function acharPorNome(lista, nome, oQue) {
  if (!nome?.trim()) throw new ErroDeUso(`Informe o nome da ${oQue.toLowerCase()}. Opções: ${lista.map((item) => item.nome).join(", ")}`);
  const alvo = comparavel(nome);
  const exato = lista.find((item) => comparavel(item.nome) === alvo);
  if (exato) return exato;
  const parecidos = lista.filter((item) => comparavel(item.nome).includes(alvo) || alvo.includes(comparavel(item.nome)));
  if (parecidos.length === 1) return parecidos[0];
  throw new ErroDeUso(`${oQue} "${nome}" não encontrada. Opções: ${lista.map((item) => item.nome).join(", ")}`);
}

function dataValida(texto, campo) {
  if (texto === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || !dataDoDia(texto)) throw new ErroDeUso(`${campo}: use AAAA-MM-DD`);
  return texto;
}

function valorValido(valor, campo = "valor") {
  if (valor === null) return null;
  if (!(valor > 0) || valor > 10_000_000) throw new ErroDeUso(`${campo} precisa ser maior que zero`);
  return Math.round(valor * 100) / 100;
}

// Os parâmetros não usam null, para o schema ficar simples e todo campo ser obrigatório. A IA manda "" (texto),
// 0 (número) ou "manter"/"automatico", e aqui isso vira null para o resto do código.
const SIM_NAO = { sim: true, nao: false, manter: null, automatico: null };
function normalizar(entrada) {
  return Object.fromEntries(
    Object.entries(entrada).map(([chave, valor]) => {
      if (typeof valor === "string" && chave === "repetir_todo_mes") return [chave, SIM_NAO[valor] ?? null];
      if (typeof valor === "string" && !valor.trim()) return [chave, null];
      if (typeof valor === "number" && valor === 0) return [chave, null];
      return [chave, valor];
    }),
  );
}

// ctx: { usuarioId, acoes: [] (cartões para o app), citados: Map (lançamentos que apareceram, para a próxima mensagem),
//        recursos: { agenda: bool } (integrações Google conectadas), anexos: arquivos que vieram com a mensagem }
export function criarFerramentas(ctx) {
  const { usuarioId } = ctx;
  const citar = (lista) => {
    for (const t of lista) ctx.citados.set(t.id, `#${t.id} ${linhaLancamento(t)}${t.categoria?.nome ? ` (${t.categoria.nome})` : ""}`);
  };
  const categorias = () => prisma.categoria.findMany({ where: { usuarioId }, orderBy: { nome: "asc" } });
  const contas = () => prisma.conta.findMany({ where: { usuarioId }, orderBy: { nome: "asc" } });

  async function registrar(promessa) {
    const acao = await promessa;
    ctx.acoes.push(acao);
    return acao;
  }

  return [
    {
      nome: "consultar_lancamentos",
      descricao:
        "Busca gastos e entradas do usuário. Use para responder perguntas (quanto, onde, quando, maiores) e para achar os ids " +
        "antes de editar ou apagar. Sem período, usa o mês atual (ou os últimos 6 meses se agrupar por mês).",
      esquema: z.strictObject({
        inicio: z.string().describe('Data inicial AAAA-MM-DD, ou "" para o padrão'),
        fim: z.string().describe('Data final AAAA-MM-DD (inclusive), ou "" para hoje'),
        tipo: z.enum(["DESPESA", "RECEITA", "AMBOS"]).describe("DESPESA para gastos (padrão), RECEITA para entradas"),
        categorias: z.array(z.string()).describe("Nomes de categorias para filtrar; lista vazia para todas"),
        busca: z.string().describe('Texto para procurar na descrição ou loja (ex.: uber, ifood), ou ""'),
        conta: z.string().describe('Nome da conta ou cartão para filtrar, ou ""'),
        agrupar: z.enum(["nenhum", "categoria", "mes", "estabelecimento"]).describe("Como somar os resultados"),
        ordenar: z.enum(["recentes", "maiores"]).describe("Ordem da lista de lançamentos"),
      }),
      async executar(f) {
        const hoje = hojeISO();
        let inicio = dataValida(f.inicio, "inicio");
        let fim = dataValida(f.fim, "fim") ?? hoje;
        if (!inicio) {
          const base = dataDoDia(hoje);
          const voltar = f.agrupar === "mes" ? 5 : 0;
          inicio = iso(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - voltar, 1)));
        }
        if (fim < inicio) [inicio, fim] = [fim, inicio];
        const todas = await categorias();
        const ids = f.categorias.map((nome) => acharPorNome(todas, nome, "Categoria").id);
        const conta = f.conta ? acharPorNome(await contas(), f.conta, "Conta") : null;
        const busca = f.busca?.trim().slice(0, 60);
        const lista = await prisma.transacao.findMany({
          where: {
            usuarioId,
            conciliadaComId: null,
            data: { gte: dataDoDia(inicio), lte: dataDoDia(fim) },
            ...(f.tipo !== "AMBOS" && { tipo: f.tipo }),
            ...(ids.length && { categoriaId: { in: ids } }),
            ...(conta && { contaId: conta.id }),
            ...(busca && {
              OR: [
                { descricao: { contains: busca, mode: "insensitive" } },
                { estabelecimento: { contains: busca, mode: "insensitive" } },
              ],
            }),
          },
          include: { categoria: { select: { nome: true } }, conta: { select: { nome: true } }, recorrencia: { select: { ativa: true } } },
          orderBy: f.ordenar === "maiores" ? [{ valor: "desc" }] : [{ data: "desc" }, { id: "desc" }],
          take: 2000,
        });
        const total = Math.round(lista.reduce((soma, t) => soma + Number(t.valor), 0) * 100) / 100;
        const resposta = { periodo: `${inicio} a ${fim}`, quantidade: lista.length, total };

        if (f.agrupar !== "nenhum") {
          const chave = {
            categoria: (t) => t.categoria?.nome ?? "Sem categoria",
            mes: (t) => iso(t.data).slice(0, 7),
            estabelecimento: (t) => t.estabelecimento ?? normalizarEstabelecimento(t.descricao) ?? t.descricao,
          }[f.agrupar];
          const grupos = new Map();
          for (const t of lista) {
            const g = grupos.get(chave(t)) ?? { nome: chave(t), total: 0, vezes: 0 };
            g.total = Math.round((g.total + Number(t.valor)) * 100) / 100;
            g.vezes += 1;
            grupos.set(g.nome, g);
          }
          resposta.grupos = [...grupos.values()].sort((a, b) => (f.agrupar === "mes" ? a.nome.localeCompare(b.nome) : b.total - a.total)).slice(0, 20);
        }
        const mostrados = lista.slice(0, 30);
        citar(mostrados);
        resposta.lancamentos = mostrados.map((t) => ({
          id: t.id,
          data: iso(t.data),
          descricao: t.descricao,
          valor: Number(t.valor),
          tipo: t.tipo,
          categoria: t.categoria?.nome ?? null,
          conta: t.conta?.nome ?? null,
          todo_mes: Boolean(t.recorrencia?.ativa),
        }));
        if (lista.length > mostrados.length) resposta.observacao = `Mostrando ${mostrados.length} de ${lista.length}. Refine a busca para ver outros.`;
        return JSON.stringify(resposta);
      },
    },

    {
      nome: "consultar_cadastros",
      descricao:
        "Lista contas e cartões, categorias, orçamentos do mês (com quanto já foi gasto), gastos fixos (com id) e " +
        "assinaturas detectadas (com chave). Use antes de mexer em qualquer um deles.",
      esquema: z.strictObject({}),
      async executar() {
        const mes = mesAtualISO();
        const [listaContas, listaCategorias, orcamentos, fixos, assinaturas] = await Promise.all([
          contas(),
          categorias(),
          statusOrcamentos(usuarioId, mes),
          prisma.recorrencia.findMany({ where: { usuarioId }, orderBy: { dia: "asc" } }),
          assinaturasDetectadas(usuarioId, mes),
        ]);
        return JSON.stringify({
          contas: listaContas.map((c) => ({ nome: c.nome, tipo: TIPOS_CONTA[c.tipo] })),
          categorias: listaCategorias.map((c) => ({ nome: c.nome, tipo: c.tipo })),
          orcamentos: orcamentos.map((o) => ({ categoria: o.categoria, limite: o.limite, gasto_no_mes: o.gasto })),
          gastos_fixos: fixos.map((r) => ({ id: r.id, descricao: r.descricao, valor: Number(r.valor), dia: r.dia, ativo: r.ativa })),
          assinaturas: assinaturas.map((a) => ({ chave: a.chave, nome: a.nome, valor_mensal: a.valorMensal, marcacao: a.marcacao ?? null })),
        });
      },
    },

    {
      nome: "criar_lancamento",
      descricao:
        "Registra um gasto ou entrada novo. Acontece na hora (o usuário pode desfazer). Para vários gastos numa frase, " +
        "chame uma vez para cada.",
      esquema: z.strictObject({
        tipo: z.enum(["DESPESA", "RECEITA"]).describe("DESPESA para gasto, RECEITA para entrada"),
        valor: z.number().describe("Valor em reais, positivo"),
        descricao: z.string().describe("Onde ou com o quê, curto: Uber, Padaria, Salário"),
        data: z.string().describe('AAAA-MM-DD, ou "" para hoje'),
        categoria: z.string().describe('Nome exato de uma categoria do usuário, ou "" para o Bolso escolher sozinho'),
        conta: z.string().describe('Nome da conta ou cartão usado, ou "" se não foi dito'),
        repetir_todo_mes: z.enum(["automatico", "sim", "nao"]).describe('"sim" se o usuário disse que repete todo mês, "nao" se disse que não, "automatico" para o Bolso decidir'),
      }),
      async executar(f) {
        const valor = valorValido(f.valor);
        if (valor === null) throw new ErroDeUso("valor é obrigatório");
        const data = dataValida(f.data, "data") ?? hojeISO();
        const descricao = (f.descricao ?? "").trim().slice(0, 120);
        if (!descricao) throw new ErroDeUso("descricao vazia");
        const categoria = f.categoria ? acharPorNome(await categorias(), f.categoria, "Categoria") : null;
        const conta = f.conta ? acharPorNome(await contas(), f.conta, "Conta") : null;
        const dados = {
          tipo: f.tipo,
          valor,
          descricao,
          data,
          ...(categoria && { categoriaId: categoria.id }),
          ...(conta && { contaId: conta.id }),
          ...(f.repetir_todo_mes !== null && { repetir: f.repetir_todo_mes }),
        };
        const { acao, resultado } = await executarAgora(usuarioId, "criar_lancamento", {
          resumo: `${f.tipo === "RECEITA" ? "Entrada" : "Gasto"} adicionado`,
          detalhes: [],
          dados,
        });
        const criada = await prisma.transacao.findUnique({ where: { id: resultado.lancamentoId }, include: { categoria: true, conta: true } });
        const detalhes = [`${linhaLancamento(criada)}${criada.categoria ? ` · ${criada.categoria.nome}` : ""}${criada.conta ? ` · ${criada.conta.nome}` : ""}`];
        if (resultado.repete) detalhes.push("Repete todo mês");
        ctx.acoes.push(await prisma.acaoAssistente.update({ where: { id: acao.id }, data: { detalhes, dados: { ...dados, lancamentoId: criada.id } } }));
        citar([criada]);
        return `Criado #${criada.id}: ${detalhes.join(" · ")}. O usuário vê um cartão com opção de desfazer.`;
      },
    },

    {
      nome: "editar_lancamentos",
      descricao:
        `Muda um ou mais lançamentos (até ${LIMITE_EM_LOTE}) pelos ids. Campos null ficam como estão. Não executa: cria uma ` +
        "proposta que o usuário confirma num botão. Mudar a categoria também ensina o Bolso para os próximos dessa loja.",
      esquema: z.strictObject({
        ids: z.array(z.number()).describe("Ids dos lançamentos, vindos de consultar_lancamentos"),
        valor: z.number().describe("Novo valor, ou 0 para não mudar"),
        descricao: z.string().describe('Nova descrição, ou "" para não mudar'),
        data: z.string().describe('Nova data AAAA-MM-DD, ou "" para não mudar'),
        categoria: z.string().describe('Nova categoria (nome exato), ou "" para não mudar'),
        conta: z.string().describe('Nova conta ou cartão (nome), ou "" para não mudar'),
        repetir_todo_mes: z.enum(["manter", "sim", "nao"]).describe('"sim" para virar gasto fixo, "nao" para parar de repetir, "manter" para não mexer'),
      }),
      async executar(f) {
        const lista = await lancamentosDoUsuario(usuarioId, f.ids);
        const mudancas = {};
        const partes = [];
        if (f.valor !== null) (mudancas.valor = valorValido(f.valor)), partes.push(`valor para ${reais(mudancas.valor)}`);
        if (f.descricao?.trim()) (mudancas.descricao = f.descricao.trim().slice(0, 120)), partes.push(`descrição para "${mudancas.descricao}"`);
        if (f.data !== null) (mudancas.data = dataValida(f.data, "data")), partes.push(`data para ${mudancas.data.split("-").reverse().join("/")}`);
        if (f.categoria !== null) {
          const categoria = acharPorNome(await categorias(), f.categoria, "Categoria");
          mudancas.categoriaId = categoria.id;
          partes.push(`categoria para ${categoria.nome}`);
        }
        if (f.conta !== null) {
          const conta = acharPorNome(await contas(), f.conta, "Conta");
          mudancas.contaId = conta.id;
          partes.push(`conta para ${conta.nome}`);
        }
        if (f.repetir_todo_mes !== null) partes.push(f.repetir_todo_mes ? "repetir todo mês" : "parar de repetir");
        if (!partes.length) throw new ErroDeUso("nenhuma mudança informada");
        if (f.repetir_todo_mes && lista.some((t) => t.tipo !== "DESPESA")) throw new ErroDeUso("só gastos podem repetir todo mês");

        const quantos = lista.length === 1 ? "1 lançamento" : `${lista.length} lançamentos`;
        const acao = await registrar(
          proporAcao(usuarioId, "editar_lancamentos", {
            resumo: `Mudar ${partes.join(", ")} em ${quantos}`,
            detalhes: lista.map(linhaLancamento),
            dados: { ids: lista.map((t) => t.id), mudancas, repetir: f.repetir_todo_mes },
          }),
        );
        citar(lista);
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa tocar em confirmar no cartão. ${acao.resumo}.`;
      },
    },

    {
      nome: "apagar_lancamentos",
      descricao: `Apaga um ou mais lançamentos (até ${LIMITE_EM_LOTE}) pelos ids. Não executa: cria uma proposta que o usuário confirma. Não dá para desfazer depois.`,
      esquema: z.strictObject({ ids: z.array(z.number()).describe("Ids dos lançamentos, vindos de consultar_lancamentos") }),
      async executar(f) {
        const lista = await lancamentosDoUsuario(usuarioId, f.ids);
        const total = lista.reduce((soma, t) => soma + Number(t.valor), 0);
        const acao = await registrar(
          proporAcao(usuarioId, "apagar_lancamentos", {
            resumo: `Apagar ${lista.length === 1 ? "1 lançamento" : `${lista.length} lançamentos`}, total ${reais(total)}`,
            detalhes: lista.map(linhaLancamento),
            dados: { ids: lista.map((t) => t.id) },
          }),
        );
        citar(lista);
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa tocar em apagar no cartão. ${acao.resumo}.`;
      },
    },

    {
      nome: "criar_conta",
      descricao: "Cadastra uma conta ou cartão novo. Acontece na hora (o usuário pode desfazer).",
      esquema: z.strictObject({
        nome: z.string().describe("Nome, ex.: Nubank, Itaú, Carteira"),
        tipo: z.enum(["CREDITO", "CORRENTE", "POUPANCA", "DINHEIRO"]),
      }),
      async executar(f) {
        const nome = (f.nome ?? "").trim().slice(0, 60);
        if (!nome) throw new ErroDeUso("nome vazio");
        if ((await contas()).some((c) => comparavel(c.nome) === comparavel(nome))) throw new ErroDeUso(`Já existe a conta ${nome}`);
        const { acao } = await executarAgora(usuarioId, "criar_conta", {
          resumo: "Conta adicionada",
          detalhes: [`${nome} · ${TIPOS_CONTA[f.tipo]}`],
          dados: { nome, tipo: f.tipo },
        });
        ctx.acoes.push(acao);
        return `Conta ${nome} criada.`;
      },
    },

    {
      nome: "alterar_conta",
      descricao:
        "Renomeia ou apaga uma conta ou cartão. Não executa: cria uma proposta que o usuário confirma. Apagar mantém os " +
        "lançamentos, que só ficam sem conta.",
      esquema: z.strictObject({
        conta: z.string().describe("Nome atual da conta"),
        acao: z.enum(["renomear", "apagar"]),
        novo_nome: z.string().describe('Novo nome quando acao é renomear; senão ""'),
      }),
      async executar(f) {
        const conta = acharPorNome(await contas(), f.conta, "Conta");
        if (f.acao === "renomear") {
          const nome = f.novo_nome?.trim().slice(0, 60);
          if (!nome) throw new ErroDeUso("informe novo_nome");
          const acao = await registrar(
            proporAcao(usuarioId, "renomear_conta", {
              resumo: `Renomear a conta ${conta.nome} para ${nome}`,
              detalhes: [],
              dados: { contaId: conta.id, nome },
            }),
          );
          return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa confirmar.`;
        }
        const usos = await prisma.transacao.count({ where: { contaId: conta.id } });
        const acao = await registrar(
          proporAcao(usuarioId, "apagar_conta", {
            resumo: `Apagar a conta ${conta.nome}`,
            detalhes: [usos ? `${usos} lançamentos continuam, só ficam sem conta` : "Nenhum lançamento usa essa conta"],
            dados: { contaId: conta.id },
          }),
        );
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa confirmar.`;
      },
    },

    {
      nome: "criar_categoria",
      descricao: "Cria uma categoria nova. Acontece na hora (o usuário pode desfazer). Antes, confira se já não existe uma parecida.",
      esquema: z.strictObject({
        nome: z.string().describe("Nome da categoria, ex.: Academia"),
        tipo: z.enum(["DESPESA", "RECEITA"]),
      }),
      async executar(f) {
        const nome = (f.nome ?? "").trim().slice(0, 40);
        if (!nome) throw new ErroDeUso("nome vazio");
        if ((await categorias()).some((c) => comparavel(c.nome) === comparavel(nome))) throw new ErroDeUso(`Já existe a categoria ${nome}`);
        const { acao } = await executarAgora(usuarioId, "criar_categoria", {
          resumo: "Categoria criada",
          detalhes: [`${nome} · ${f.tipo === "RECEITA" ? "entradas" : "gastos"}`],
          dados: { nome: nome.charAt(0).toUpperCase() + nome.slice(1), tipo: f.tipo },
        });
        ctx.acoes.push(acao);
        return `Categoria ${nome} criada.`;
      },
    },

    {
      nome: "definir_orcamento",
      descricao:
        "Define ou remove o limite mensal de uma categoria. Um orçamento novo é criado na hora; mudar ou remover um que já " +
        "existe vira proposta para o usuário confirmar.",
      esquema: z.strictObject({
        categoria: z.string().describe("Nome da categoria"),
        valor_mensal: z.number().describe("Limite por mês em reais, ou 0 para remover o orçamento"),
      }),
      async executar(f) {
        const categoria = acharPorNome(await categorias(), f.categoria, "Categoria");
        const valorMensal = valorValido(f.valor_mensal, "valor_mensal");
        const atual = await prisma.orcamento.findUnique({ where: { usuarioId_categoriaId: { usuarioId, categoriaId: categoria.id } } });
        const dados = { categoriaId: categoria.id, valorMensal };
        if (!atual) {
          if (valorMensal === null) throw new ErroDeUso(`${categoria.nome} não tem orçamento`);
          const { acao } = await executarAgora(usuarioId, "definir_orcamento", {
            resumo: "Orçamento criado",
            detalhes: [`${categoria.nome} · ${reais(valorMensal)} por mês`],
            dados,
          });
          ctx.acoes.push(acao);
          return `Orçamento de ${categoria.nome} criado: ${reais(valorMensal)} por mês.`;
        }
        const resumo =
          valorMensal === null
            ? `Remover o orçamento de ${categoria.nome} (${reais(Number(atual.valorMensal))} por mês)`
            : `Mudar o orçamento de ${categoria.nome} de ${reais(Number(atual.valorMensal))} para ${reais(valorMensal)} por mês`;
        const acao = await registrar(proporAcao(usuarioId, "definir_orcamento", { resumo, detalhes: [], dados }));
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa confirmar.`;
      },
    },

    {
      nome: "alterar_gasto_fixo",
      descricao:
        "Pausa, retoma, edita (valor ou dia) ou apaga um gasto fixo pelo id de consultar_cadastros. Não executa: cria uma " +
        "proposta que o usuário confirma. Apagar mantém os lançamentos que ele já fez.",
      esquema: z.strictObject({
        id: z.number().describe("Id do gasto fixo"),
        acao: z.enum(["pausar", "retomar", "editar", "apagar"]),
        valor: z.number().describe("Novo valor mensal quando acao é editar; senão 0"),
        dia: z.number().describe("Novo dia do vencimento (1 a 31) quando acao é editar; senão 0"),
      }),
      async executar(f) {
        const fixo = await prisma.recorrencia.findFirst({ where: { id: Number(f.id) || 0, usuarioId } });
        if (!fixo) throw new ErroDeUso(`Gasto fixo ${f.id} não encontrado; use consultar_cadastros`);
        const valor = f.acao === "editar" ? valorValido(f.valor, "valor") : null;
        const dia = f.acao === "editar" && f.dia !== null ? f.dia : null;
        if (dia !== null && !(Number.isInteger(dia) && dia >= 1 && dia <= 31)) throw new ErroDeUso("dia vai de 1 a 31");
        if (f.acao === "editar" && valor === null && dia === null) throw new ErroDeUso("informe valor ou dia");
        const resumo = {
          pausar: `Pausar o gasto fixo ${fixo.descricao}`,
          retomar: `Voltar a lançar ${fixo.descricao} todo mês`,
          apagar: `Apagar o gasto fixo ${fixo.descricao}`,
          editar: `Mudar ${fixo.descricao}: ${[valor && `valor para ${reais(valor)}`, dia && `todo dia ${dia}`].filter(Boolean).join(", ")}`,
        }[f.acao];
        const acao = await registrar(
          proporAcao(usuarioId, "alterar_gasto_fixo", {
            resumo,
            detalhes: f.acao === "apagar" ? ["Os lançamentos que ele já fez continuam"] : [],
            dados: { recorrenciaId: fixo.id, acao: f.acao, valor, dia },
          }),
        );
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa confirmar.`;
      },
    },

    {
      nome: "marcar_assinatura",
      descricao:
        'Marca uma assinatura detectada (chave de consultar_cadastros): "vou_cancelar" faz o Bolso avisar se cobrar de novo, ' +
        '"nao_e_assinatura" tira da lista, "desmarcar" desfaz a marcação. Vira proposta para o usuário confirmar.',
      esquema: z.strictObject({
        chave: z.string().describe("Chave da assinatura"),
        acao: z.enum(["vou_cancelar", "nao_e_assinatura", "desmarcar"]),
      }),
      async executar(f) {
        const assinatura = (await assinaturasDetectadas(usuarioId, mesAtualISO())).find((a) => a.chave === f.chave);
        if (!assinatura) throw new ErroDeUso(`Assinatura ${f.chave} não encontrada; use consultar_cadastros`);
        const tipo = { vou_cancelar: "cancelar", nao_e_assinatura: "ignorar", desmarcar: null }[f.acao];
        const resumo = {
          vou_cancelar: `Marcar ${assinatura.nome} como "vou cancelar" (o Bolso avisa se cobrar de novo)`,
          nao_e_assinatura: `Tirar ${assinatura.nome} das cobranças recorrentes`,
          desmarcar: `Desfazer a marcação de ${assinatura.nome}`,
        }[f.acao];
        const acao = await registrar(
          proporAcao(usuarioId, "marcar_assinatura", { resumo, detalhes: [], dados: { chave: `assinatura:${assinatura.chave}`, tipo } }),
        );
        return `Proposta #${acao.id} criada e AINDA NÃO FEITA: o usuário precisa confirmar.`;
      },
    },

    ...(ctx.anexos?.length ? [importarAnexo(ctx, { citar, contas })] : []),
    ...(ctx.recursos?.agenda ? ferramentasDaAgenda(usuarioId) : []),
  ];
}

const MAX_LINHAS_NO_CARTAO = 8;

// Lê um anexo da mensagem e lança o que tem nele. Só existe quando a mensagem trouxe anexos:
// o arquivo não fica guardado, e a importação é pedida pelo usuário, por isso acontece na hora (com desfazer)
function importarAnexo(ctx, { citar, contas }) {
  const { usuarioId } = ctx;
  return {
    nome: "importar_anexo",
    descricao:
      "Lê um anexo desta mensagem (cupom, fatura, extrato, comprovante, conta) e lança os gastos e entradas dele, " +
      "com categoria, itens do cupom e parcelas. Acontece na hora (o usuário pode desfazer). O mesmo arquivo não é importado duas vezes.",
    esquema: z.strictObject({
      anexo: z.number().describe("Número do anexo: 1 para o primeiro"),
      tipo: z
        .enum(["automatico", "CUPOM", "FATURA", "EXTRATO", "COMPROVANTE", "CONTA_CONSUMO"])
        .describe('O que é o arquivo: CUPOM fiscal, FATURA de cartão, EXTRATO bancário, COMPROVANTE de Pix ou transferência, CONTA_CONSUMO (luz, água, boleto), ou "automatico" pelo formato'),
      conta: z.string().describe('Nome da conta ou cartão dos lançamentos, ou "" se não foi dito'),
    }),
    async executar(f) {
      const anexo = ctx.anexos[f.anexo - 1];
      if (!anexo) throw new ErroDeUso(`não existe o anexo ${f.anexo}; esta mensagem tem ${ctx.anexos.length}`);
      const conta = f.conta ? acharPorNome(await contas(), f.conta, "Conta") : null;
      await recusarRepetido(usuarioId, anexo.hashConteudo);

      // Lido aqui mesmo, sem passar pela fila: a resposta do chat já sai com o resultado
      const documento = await prisma.documento.create({
        data: {
          usuarioId,
          contaId: conta?.id,
          tipo: f.tipo === "automatico" ? tipoPadrao(anexo.mimeType) : f.tipo,
          mimeType: anexo.mimeType,
          conteudo: anexo.conteudo,
          hashConteudo: anexo.hashConteudo,
          status: "PROCESSANDO",
          tentativas: 1,
        },
      });
      await processarDocumento(documento);
      const lido = await prisma.documento.findUnique({
        where: { id: documento.id },
        include: { transacoes: { include: { categoria: true }, orderBy: { data: "asc" } } },
      });
      if (lido.status === "PENDENTE") {
        return "A leitura falhou por instabilidade da IA. O Bolso tenta de novo sozinho em instantes; os lançamentos vão aparecer no app.";
      }
      if (lido.status === "ERRO") throw new ErroDeUso(`não consegui ler o anexo: ${lido.erro}`);
      if (!lido.transacoes.length) {
        await prisma.documento.delete({ where: { id: lido.id } });
        return `Nada foi lançado: não achei gastos ou entradas no anexo.${lido.observacao ? ` Observação da leitura: ${lido.observacao}` : ""}`;
      }

      const linhas = lido.transacoes.map((t) => `${linhaLancamento(t)}${t.categoria ? ` · ${t.categoria.nome}` : ""}`);
      const total = lido.transacoes.length;
      const detalhes = linhas.slice(0, MAX_LINHAS_NO_CARTAO);
      if (total > MAX_LINHAS_NO_CARTAO) detalhes.push(`e mais ${total - MAX_LINHAS_NO_CARTAO}`);
      ctx.acoes.push(
        await prisma.acaoAssistente.create({
          data: {
            usuarioId,
            tipo: "importar_anexo",
            situacao: "FEITA",
            resumo: total === 1 ? "1 lançamento importado" : `${total} lançamentos importados`,
            detalhes,
            dados: { documentoId: lido.id },
            desfazer: { documentoId: lido.id },
            concluidaEm: new Date(),
          },
        }),
      );
      citar(lido.transacoes);
      return [
        `Importados ${total} de ${anexo.nome}. O usuário vê um cartão com opção de desfazer.`,
        ...lido.transacoes.map((t, i) => `#${t.id} ${linhas[i]}`),
        lido.observacao && `Observação da leitura: ${lido.observacao}`,
      ]
        .filter(Boolean)
        .join("\n");
    },
  };
}

// Google Agenda: criar na agenda dele é o que o usuário pediu e dá para apagar lá, por isso acontece na hora
function ferramentasDaAgenda(usuarioId) {
  return [
    {
      nome: "criar_lembrete_agenda",
      descricao:
        "Cria um evento com aviso na Google Agenda do usuário (pagar uma conta, vencimento da fatura, renovar algo). " +
        "Acontece na hora. Para os gastos fixos todos de uma vez, use agendar_gastos_fixos.",
      esquema: z.strictObject({
        titulo: z.string().describe("Título curto do evento, como: Pagar fatura do Nubank"),
        data: z.string().describe("AAAA-MM-DD"),
        hora: z.string().describe('HH:MM em 24 horas, ou "" para o dia inteiro'),
        avisar_minutos_antes: z.number().describe("Minutos de antecedência do aviso, ou 0 para o padrão (1 hora antes; no dia inteiro, 9h do dia anterior)"),
        observacao: z.string().describe('Detalhes para a descrição do evento, como o valor, ou ""'),
      }),
      async executar(f) {
        const titulo = (f.titulo ?? "").trim().slice(0, 200);
        if (!titulo) throw new ErroDeUso("titulo vazio");
        const data = dataValida(f.data, "data");
        if (!data) throw new ErroDeUso("data é obrigatória");
        if (f.hora !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.hora)) throw new ErroDeUso("hora: use HH:MM, de 00:00 a 23:59");
        const minutos = f.avisar_minutos_antes;
        if (minutos !== null && !(Number.isInteger(minutos) && minutos > 0 && minutos <= 40320)) {
          throw new ErroDeUso("avisar_minutos_antes vai de 1 a 40320 (4 semanas)");
        }
        const { link } = await criarLembrete(usuarioId, {
          titulo,
          data,
          hora: f.hora,
          minutosAntes: minutos,
          observacao: f.observacao?.trim().slice(0, 1000) || null,
        });
        return `Evento criado na Google Agenda: ${titulo}, ${data.split("-").reverse().join("/")}${f.hora ? ` às ${f.hora}` : " (dia inteiro)"}. Link: ${link}`;
      },
    },

    {
      nome: "agendar_gastos_fixos",
      descricao:
        "Coloca todos os gastos fixos ativos na Google Agenda como eventos que se repetem todo mês no dia do vencimento, " +
        "com aviso na véspera. Chamar de novo atualiza a agenda: corrige valores e dias e tira os pausados ou apagados. Acontece na hora.",
      esquema: z.strictObject({}),
      async executar() {
        const { criados, atualizados, removidos } = await sincronizarFixos(usuarioId);
        if (!criados.length && !atualizados.length && !removidos) return "O usuário não tem gastos fixos ativos; nada foi para a agenda.";
        return [
          criados.length && `Criados: ${criados.join(", ")}.`,
          atualizados.length && `Atualizados: ${atualizados.join(", ")}.`,
          removidos && `Removidos da agenda (pausados ou apagados no Bolso): ${removidos}.`,
        ]
          .filter(Boolean)
          .join(" ");
      },
    },
  ];
}

// Roda uma ferramenta: erros de uso voltam como texto para a IA corrigir; o resto sobe
export async function rodarFerramenta(ferramenta, entrada) {
  try {
    return { texto: await ferramenta.executar(normalizar(ferramenta.esquema.parse(entrada))), erro: false };
  } catch (erro) {
    if (erro instanceof ErroDeUso || erro instanceof z.ZodError || erro.status === 400 || erro.status === 404 || erro.status === 409) {
      return { texto: `Erro: ${erro.message}`, erro: true };
    }
    throw erro;
  }
}
