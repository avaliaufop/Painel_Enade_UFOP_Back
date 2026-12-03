// Gera uma cópia estática da API: cada resposta vira um arquivo, para o site funcionar sem servidor
// (por exemplo, no GitHub Pages). Uso:
//   node scripts/exportar-estatico.js <pasta-de-saida>
//
// As respostas saem da própria API (o app é aberto numa porta local e cada rota é pedida), então os
// arquivos têm exatamente o que o site recebe do servidor. Exporta só o que a API já mostra: os exports
// do Moodle não são copiados, só os totais e as médias que a rota de desempenho calcula.
//
// Onde cada rota vai parar (o front faz a mesma conta em src/api.js):
//   /enade/cursos                    -> enade/cursos.json
//   /enade/ec?ano=2023               -> enade/ec/2023.json
//   /enade/ec/questoes?ano=2023      -> enade/ec/questoes/2023.json
//   /relatorios/2023/download        -> relatorios/2023/download.pdf
//   /enade/imagens/...               -> enade/imagens/... (cópia da pasta)
const fs = require('fs');
const path = require('path');

// Sem limite de requisições: o script pede todas as rotas de uma vez.
process.env.LIMITE_REQUISICOES = '1000000';
process.env.LIMITE_DOWNLOADS = '1000000';

const app = require('../app');

// Mesma conversão do front (src/api.js). O valor de cada parâmetro vira uma pasta a mais.
function arquivoDaRota(rota) {
    const [caminho, busca] = rota.split('?');
    const valores = [...new URLSearchParams(busca ?? '').values()];
    if (caminho.endsWith('/download')) return `${caminho}.pdf`;
    return `${[caminho, ...valores].join('/')}.json`;
}

async function exportar(pastaDeSaida) {
    const servidor = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${servidor.address().port}/api`;
    let arquivos = 0;

    async function salvar(rota) {
        const resposta = await fetch(`${base}${rota}`);
        if (!resposta.ok) throw new Error(`${rota} respondeu ${resposta.status}`);
        const destino = path.join(pastaDeSaida, arquivoDaRota(rota));
        fs.mkdirSync(path.dirname(destino), { recursive: true });
        fs.writeFileSync(destino, Buffer.from(await resposta.arrayBuffer()));
        arquivos++;
        return destino.endsWith('.json') ? JSON.parse(fs.readFileSync(destino, 'utf8')) : null;
    }

    try {
        const cursos = await salvar('/enade/cursos');
        for (const curso of cursos) {
            await salvar(`/enade/${curso.chave}`);
            const anos = new Set([...(curso.anos ?? []), ...(curso.anosComAssuntos ?? [])]);
            for (const ano of anos) await salvar(`/enade/${curso.chave}?ano=${ano}`);
            if (curso.anosComQuestoes?.length) {
                await salvar(`/enade/${curso.chave}/questoes`);
                for (const ano of curso.anosComQuestoes) await salvar(`/enade/${curso.chave}/questoes?ano=${ano}`);
                await salvar(`/enade/${curso.chave}/desempenho-areas`);
            }
        }

        await salvar('/avaliaufop');
        const desempenho = await salvar('/desempenho');
        for (const curso of desempenho) await salvar(`/desempenho/${curso.chave}`);
        await salvar('/resultados');

        const relatorios = await salvar('/relatorios');
        for (const r of relatorios) await salvar(`/relatorios/${r.ano}/download`);
        const relatoriosDeCurso = await salvar('/relatorios/curso');
        for (const r of relatoriosDeCurso) await salvar(`/relatorios/curso/${r.curso}/${r.ano}/download`);
    } finally {
        servidor.close();
    }

    // As imagens das questões já são arquivos: só copia a pasta
    fs.cpSync(path.join(__dirname, '..', 'data', 'questoes-imagens'), path.join(pastaDeSaida, 'enade', 'imagens'), {
        recursive: true,
        filter: (origem) => !path.basename(origem).startsWith('.'),
    });

    return arquivos;
}

if (require.main === module) {
    const pasta = process.argv[2];
    if (!pasta) {
        console.error('Uso: node scripts/exportar-estatico.js <pasta-de-saida>');
        process.exit(1);
    }
    exportar(path.resolve(pasta))
        .then((n) => console.log(`${n} respostas da API exportadas para ${path.resolve(pasta)}`))
        .catch((erro) => {
            console.error(erro);
            process.exit(1);
        });
}

module.exports = { exportar, arquivoDaRota };
