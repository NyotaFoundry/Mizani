import type { ApiHandler } from '../lib/transfer-relay.ts';
import {
  RelayError,
  apiHandler,
  consumeTransfer,
  createTransfer,
  expectExactKeys,
  getTransferChunk,
  getTransferStatus,
  parseChunkBody,
  parseChunkIndex,
  parseCreateBody,
  parseTransferId,
  readJsonBody,
  requestHeader,
  requireSameOriginOrReject,
  sendError,
  sendJson,
  takeCreateRateLimit,
  putTransferChunk,
} from '../lib/transfer-relay.ts';

export const config = {
  api: {
    bodyParser: { sizeLimit: '512kb' },
  },
};

const handler: ApiHandler = async (request, response) => {
  await apiHandler(async () => {
    const method = request.method?.toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      response.setHeader('Allow', 'GET, POST');
      sendError(response, 405, 'method_not_allowed');
      return;
    }
    if (!requireSameOriginOrReject(request, response)) return;
    if (method === 'GET') {
      await readTransfer(request, response);
      return;
    }
    await postTransferAction(request, response);
  }, response);
};

export default handler;

async function postTransferAction(request: Parameters<ApiHandler>[0], response: Parameters<ApiHandler>[1]): Promise<void> {
  const body = readJsonBody(request);
  if (body['action'] === 'create') {
    const create = parseCreateBody(body);
    if (!(await takeCreateRateLimit(request))) throw new RelayError(429, 'too_many_transfers');
    const created = await createTransfer(create.webPublicKey);
    sendJson(response, 201, { id: created.id, expiresAt: created.metadata.expiresAt });
    return;
  }

  if (body['action'] === 'write') {
    expectExactKeys(body, ['action', 'id', 'index', 'totalBytes', 'chunkCount', 'phonePublicKey', 'ciphertext']);
    const id = parseTransferId(typeof body['id'] === 'string' ? body['id'] : undefined);
    const chunk = parseChunkBody({
      action: body['action'],
      index: body['index'],
      totalBytes: body['totalBytes'],
      chunkCount: body['chunkCount'],
      phonePublicKey: body['phonePublicKey'],
      ciphertext: body['ciphertext'],
    });
    const stored = await putTransferChunk(
      id,
      chunk.index,
      chunk.totalBytes,
      chunk.chunkCount,
      chunk.phonePublicKey,
      chunk.ciphertext,
      chunk.cipherBytes,
    );
    sendJson(response, stored ? 201 : 200, { accepted: true });
    return;
  }

  if (body['action'] === 'consume') {
    expectExactKeys(body, ['action', 'id']);
    const id = parseTransferId(typeof body['id'] === 'string' ? body['id'] : undefined);
    if (!(await consumeTransfer(id))) throw new RelayError(404, 'transfer_not_found');
    sendJson(response, 200, { consumed: true });
    return;
  }

  throw new RelayError(400, 'invalid_action');
}

async function readTransfer(request: Parameters<ApiHandler>[0], response: Parameters<ApiHandler>[1]): Promise<void> {
  const authorization = requestHeader(request, 'authorization');
  const match = authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/);
  if (!match) throw new RelayError(401, 'authorization_required');
  const id = parseTransferId(match[1]);
  const query = request.query ?? {};
  const queryKeys = Object.keys(query);
  if (queryKeys.some((key) => key !== 'chunk') || queryKeys.length > 1) throw new RelayError(400, 'invalid_query');

  const status = await getTransferStatus(id);
  if (!status) throw new RelayError(404, 'transfer_not_found');
  const chunkQuery = query['chunk'];
  if (chunkQuery === undefined) {
    sendJson(response, 200, {
      version: status.metadata.version,
      webPublicKey: status.metadata.webPublicKey,
      totalBytes: status.metadata.totalBytes,
      chunkCount: status.metadata.chunkCount,
      createdAt: status.metadata.createdAt,
      expiresAt: status.metadata.expiresAt,
      phonePublicKey: status.phonePublicKey,
      receivedChunks: status.receivedChunks,
    });
    return;
  }

  if (status.metadata.chunkCount === null) throw new RelayError(425, 'transfer_not_ready');
  const index = parseChunkIndex(chunkQuery);
  if (index >= status.metadata.chunkCount) throw new RelayError(404, 'chunk_not_found');
  const chunk = await getTransferChunk(id, index);
  if (!chunk) throw new RelayError(425, 'transfer_not_ready');
  sendJson(response, 200, chunk);
}
