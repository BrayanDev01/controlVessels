<script>
import { ptCheckbox, ptSwitch } from '../../utils/checklistUtils.js';
import { apiError, create, list, remove, update } from '../../services/checklistApi.js';
import InputSwitch from 'primevue/inputswitch';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default {
    components: { InputSwitch },
    data() {
        return {
            objetos: [],
            localidades: [],
            config: null,
            novoObjeto: { nome: '', tipo: 'Empurrador' },
            novaLocalidade: '',
            novoGestor: '',
            novoQualidade: '',
            tiposObjeto: ['Empurrador', 'Balsa', 'Barcaça', 'Outros'],
            loading: true,
        };
    },
    methods: {
        ptCheckbox,
        ptSwitch,
        async load() {
            this.loading = true;
            try {
                const [objetos, localidades, configs] = await Promise.all([
                    list('ChecklistObjeto', { order: 'nome' }),
                    list('ChecklistLocalidade', { order: 'nome' }),
                    list('ChecklistConfig', { limit: 1 }),
                ]);
                this.objetos = objetos;
                this.localidades = localidades;
                this.config = configs[0] || null;
            } catch (error) {
                this.erro(error);
            } finally {
                this.loading = false;
            }
        },
        erro(error) {
            console.log(error);
            this.$toast.add({ severity: 'error', summary: 'Erro', detail: apiError(error), life: 4000 });
        },
        ok(msg) {
            this.$toast.add({ severity: 'success', summary: 'Sucesso!', detail: msg, life: 2500 });
        },

        // ---- Objetos / embarcações ----
        async addObjeto() {
            const nome = this.novoObjeto.nome.trim();
            if (!nome) return;
            if (this.objetos.some((o) => o.nome.toLowerCase() === nome.toLowerCase())) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Já existe com esse nome.', life: 3000 });
                return;
            }
            try {
                await create('ChecklistObjeto', { nome, tipo: this.novoObjeto.tipo, ativo: true });
                this.novoObjeto.nome = '';
                this.ok('Cadastrado');
                this.load();
            } catch (error) {
                this.erro(error);
            }
        },
        // ---- Localidades ----
        async addLocalidade() {
            const nome = this.novaLocalidade.trim();
            if (!nome) return;
            if (this.localidades.some((o) => o.nome.toLowerCase() === nome.toLowerCase())) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'Já existe com esse nome.', life: 3000 });
                return;
            }
            try {
                await create('ChecklistLocalidade', { nome, ativo: true });
                this.novaLocalidade = '';
                this.ok('Cadastrada');
                this.load();
            } catch (error) {
                this.erro(error);
            }
        },
        async toggleAtivo(className, item) {
            try {
                await update(className, item.objectId, { ativo: item.ativo !== false });
            } catch (error) {
                this.erro(error);
                this.load();
            }
        },
        async excluir(className, item) {
            if (!window.confirm(`Excluir "${item.nome}"? Checklists já feitos continuam com o nome gravado.`)) return;
            try {
                await remove(className, item.objectId);
                this.ok('Excluído');
                this.load();
            } catch (error) {
                this.erro(error);
            }
        },

        // ---- E-mails (ChecklistConfig) ----
        async salvarEmails(campo, lista) {
            try {
                if (this.config) {
                    await update('ChecklistConfig', this.config.objectId, { [campo]: lista });
                } else {
                    await create('ChecklistConfig', { gestoresEmails: [], qualidadeEmails: [], [campo]: lista });
                }
                this.load();
            } catch (error) {
                this.erro(error);
            }
        },
        async addEmail(campo, modelKey) {
            const email = this[modelKey].trim().toLowerCase();
            if (!EMAIL_RE.test(email)) {
                this.$toast.add({ severity: 'warn', summary: 'Atenção', detail: 'E-mail inválido.', life: 3000 });
                return;
            }
            const atual = this.config?.[campo] || [];
            if (atual.includes(email)) return;
            await this.salvarEmails(campo, [...atual, email]);
            this[modelKey] = '';
        },
        async removeEmail(campo, email) {
            await this.salvarEmails(campo, (this.config?.[campo] || []).filter((e) => e !== email));
        },
    },
    mounted() {
        this.load();
    },
};
</script>

<template>
    <div class="cadastros">
        <!-- E-mails -->
        <section class="card">
            <div class="titleForm"><i class="pi pi-envelope"></i> E-mails dos gestores</div>
            <small class="hint">Aparecem na lista de "Solicitar liberação com pendência". O gestor precisa entrar no Qualifix com o usuário deste e-mail para assinar.</small>
            <div class="addRow">
                <InputText v-model="novoGestor" placeholder="gestor@empresa.com.br" class="grow" @keyup.enter="addEmail('gestoresEmails', 'novoGestor')" />
                <Button icon="pi pi-plus" class="acceptButton" @click="addEmail('gestoresEmails', 'novoGestor')" />
            </div>
            <div v-for="e in config?.gestoresEmails || []" :key="e" class="listRow">
                <span class="grow">{{ e }}</span>
                <Button icon="pi pi-trash" text rounded severity="danger" @click="removeEmail('gestoresEmails', e)" />
            </div>
        </section>

        <section class="card">
            <div class="titleForm"><i class="pi pi-verified"></i> E-mails da Qualidade</div>
            <small class="hint">Recebem o aviso quando um plano de ação é enviado para aprovação.</small>
            <div class="addRow">
                <InputText v-model="novoQualidade" placeholder="qualidade@empresa.com.br" class="grow" @keyup.enter="addEmail('qualidadeEmails', 'novoQualidade')" />
                <Button icon="pi pi-plus" class="acceptButton" @click="addEmail('qualidadeEmails', 'novoQualidade')" />
            </div>
            <div v-for="e in config?.qualidadeEmails || []" :key="e" class="listRow">
                <span class="grow">{{ e }}</span>
                <Button icon="pi pi-trash" text rounded severity="danger" @click="removeEmail('qualidadeEmails', e)" />
            </div>
        </section>
    </div>
</template>

<style scoped>
.cadastros {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
}
.card {
    border: 1px solid rgb(230, 230, 230);
    border-radius: 10px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.titleForm {
    font-size: large;
    font-weight: bolder;
    display: flex;
    align-items: center;
    gap: 8px;
}
.addRow,
.listRow {
    display: flex;
    align-items: center;
    gap: 8px;
}
.listRow {
    padding: 4px 0;
    border-bottom: 1px solid rgb(240, 240, 240);
}
.grow {
    flex: 1;
}
.tipo {
    width: 160px;
}
.inativo {
    color: #9ca3af;
    text-decoration: line-through;
}
.hint {
    color: gray;
}
.acceptButton {
    background-color: var(--secondary-color-gc);
    border: none;
    color: var(--primary-color-gc);
}
@media (max-width: 900px) {
    .cadastros { grid-template-columns: 1fr; }
}
</style>
