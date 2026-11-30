import axios from 'axios';

const BASE = import.meta.env.VITE_URL_API;

function headers(extra = {}) {
    return {
        'X-Parse-REST-API-Key': `${import.meta.env.VITE_XPARSE_REST_API_KEY}`,
        'X-Parse-Application-Id': `${import.meta.env.VITE_XPARSE_APP_ID}`,
        ...extra,
    };
}

export const pointer = (className, objectId) => ({ __type: 'Pointer', className, objectId });

export async function list(className, params = {}) {
    const { data } = await axios.get(`${BASE}classes/${className}`, {
        params: { order: '-createdAt', limit: 1000, ...params },
        headers: headers(),
    });
    return data.results;
}

export async function count(className, where = {}) {
    const { data } = await axios.get(`${BASE}classes/${className}`, {
        params: { where: JSON.stringify(where), count: 1, limit: 0 },
        headers: headers(),
    });
    return data.count;
}

export async function get(className, id, params = {}) {
    const { data } = await axios.get(`${BASE}classes/${className}/${id}`, { params, headers: headers() });
    return data;
}

export async function create(className, body) {
    const { data } = await axios.post(`${BASE}classes/${className}`, body, { headers: headers() });
    return data; // { objectId, createdAt }
}

export async function update(className, id, body) {
    const { data } = await axios.put(`${BASE}classes/${className}/${id}`, body, { headers: headers() });
    return data;
}

export async function remove(className, id) {
    const { data } = await axios.delete(`${BASE}classes/${className}/${id}`, { headers: headers() });
    return data;
}

/**
 * Envia um arquivo para o Parse Files do Back4app.
 * Usa o sessionToken do usuário logado porque, por padrão, o Parse Server
 * só permite upload de arquivos para usuários autenticados.
 */
export async function uploadFile(file) {
    const user = JSON.parse(localStorage.getItem('loggedUser') || 'null');
    const safeName = file.name
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z0-9._-]/g, '_');

    const { data } = await axios.post(`${BASE}files/${Date.now()}_${safeName}`, file, {
        headers: headers({
            'Content-Type': file.type || 'application/octet-stream',
            ...(user?.sessionToken ? { 'X-Parse-Session-Token': user.sessionToken } : {}),
        }),
    });

    return { name: file.name, url: data.url, type: file.type || '', uploadedAt: new Date().toISOString() };
}
