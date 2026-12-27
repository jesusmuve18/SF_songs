/** Leer y guardar archivos del repositorio desde el navegador, para los editores del móvil. */
const FILES_API = 'https://api.github.com/repos/jesusmuve18/SF_songs/contents/';
const BRANCH = 'main';

export const getToken = () => (localStorage.getItem('sf_gh_token') || '').trim();

const toBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''));
const fromBase64 = (data) => new TextDecoder().decode(Uint8Array.from(atob(data.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function request(path, method, body) {
    const url = FILES_API + path.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(method === 'GET' ? `${url}?ref=${BRANCH}` : url, {
        method,
        headers: { Authorization: `Bearer ${getToken()}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
        body: body && JSON.stringify({ ...body, branch: BRANCH }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Error de GitHub (${res.status})`);
    return data;
}

/** { data, sha }: el JSON y la versión que hay que indicar al guardarlo o borrarlo. */
export async function readJson(path) {
    const { content, sha } = await request(path, 'GET');
    return { data: JSON.parse(fromBase64(content)), sha };
}

/** Devuelve el sha nuevo. Sin sha, el archivo tiene que ser nuevo. */
export async function writeText(path, text, message, sha) {
    const { content } = await request(path, 'PUT', { message, content: toBase64(text), ...(sha ? { sha } : {}) });
    return content.sha;
}

export const deleteFile = (path, message, sha) => request(path, 'DELETE', { message, sha });
