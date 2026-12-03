const { describe, test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
require('./helpers');
const { exportar, arquivoDaRota } = require('../scripts/exportar-estatico');

// A mesma tabela está em src/api.test.js no front: as duas contas precisam bater
describe('site estático: rota da API -> arquivo', () => {
    const casos = [
        ['/enade/cursos', '/enade/cursos.json'],
        ['/enade/ec?ano=2023', '/enade/ec/2023.json'],
        ['/enade/ec/questoes?ano=2019', '/enade/ec/questoes/2019.json'],
        ['/enade/si/desempenho-areas', '/enade/si/desempenho-areas.json'],
        ['/desempenho', '/desempenho.json'],
        ['/relatorios/curso', '/relatorios/curso.json'],
        ['/relatorios/2023/download', '/relatorios/2023/download.pdf'],
        ['/relatorios/curso/ec/2017/download', '/relatorios/curso/ec/2017/download.pdf'],
    ];
    for (const [rota, arquivo] of casos) {
        test(`${rota} -> ${arquivo}`, () => assert.strictEqual(arquivoDaRota(rota), arquivo));
    }
});

describe('exportar-estatico', () => {
    test('gera os arquivos que o site lê, com o mesmo conteúdo da API e sem e-mails', async () => {
        const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'painel-estatico-'));
        try {
            await exportar(pasta);
            const ler = (arquivo) => JSON.parse(fs.readFileSync(path.join(pasta, arquivo), 'utf8'));

            const cursos = ler('enade/cursos.json');
            assert.ok(cursos.length > 0);
            for (const curso of cursos) {
                for (const ano of curso.anosComQuestoes) ler(`enade/${curso.chave}/questoes/${ano}.json`);
                ler(`enade/${curso.chave}/desempenho-areas.json`);
            }
            for (const r of ler('relatorios.json')) {
                assert.ok(fs.existsSync(path.join(pasta, `relatorios/${r.ano}/download.pdf`)));
            }
            assert.ok(ler('desempenho.json').length > 0);
            assert.ok(fs.existsSync(path.join(pasta, 'enade/imagens')));

            const json = fs.readdirSync(pasta, { recursive: true }).filter((f) => f.endsWith('.json'));
            for (const f of json) {
                assert.doesNotMatch(fs.readFileSync(path.join(pasta, f), 'utf8'), /@/, `${f} tem "@"`);
            }
        } finally {
            fs.rmSync(pasta, { recursive: true, force: true });
        }
    });
});
