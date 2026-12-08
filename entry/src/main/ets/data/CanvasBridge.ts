import { extractKnowledgeText } from '../vendor/desktop/knowledge-search-text';
import { rcp } from '@kit.RemoteCommunicationKit';
import { parseCanvasCourseId,parseCanvasPersonalTokenInput } from '../vendor/desktop/canvas-model';

export const CANVAS_ORIGIN = 'https://oc.sjtu.edu.cn';


const MAX_PAGES = 8;

function pageError(): Error {
  return Error('Canvas 分页链接不安全或无法识别；读取不完整，未导入。');
}

// Canvas returns absolute opaque navigation URLs. Treat the query as opaque
// after checking its keys; never copy a new host, path, or identity into GET.
function nextPage(headers: rcp.ResponseHeaders | undefined, endpoint: string): string {
  if (!headers) return '';
  const fields: string[] = [];
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() !== 'link') continue;
    const value = headers[key];
    if (typeof value === 'string') fields.push(value);
    else if (Array.isArray(value)) fields.push(...value);
  }
  if (!fields.length) return '';
  let remaining = fields.join(',').trim();
  if (!remaining || remaining.length > 16384 || /[\r\n]/.test(remaining)) throw pageError();
  let next = '';
  while (remaining) {
    const part = /^<([^<>]+)>[ \t]*;[ \t]*rel[ \t]*=[ \t]*(?:"([a-z ]+)"|([a-z]+))[ \t]*(,|$)/i.exec(remaining);
    if (!part) throw pageError();
    remaining = remaining.slice(part[0].length).trim();
    if (part[4] && !remaining) throw pageError();
    if (!(part[2] || part[3]).toLowerCase().split(/ +/).includes('next')) continue;
    if (next) throw pageError();
    const link = part[1];
    const queryStart = link.indexOf('?');
    if (queryStart < 0 || link.length > 4096 ||
        !/^[A-Za-z0-9._~!$&'()*+,;=:@/?\[\]%-]+$/.test(link)) throw pageError();
    const target = link.slice(0,queryStart);
    if (target !== CANVAS_ORIGIN + endpoint && target !== CANVAS_ORIGIN + endpoint + '.json') throw pageError();
    const query = link.slice(queryStart+1);
    if (!query || /%(?![0-9a-f]{2})/i.test(query)) throw pageError();
    for (const field of query.split(/[&;]/)) {
      const key = decodeURIComponent(field.split('=',1)[0]);
      if (!/^[A-Za-z0-9_[\]-]+$/.test(key) || /^(?:access_token|as_user_id|oauth_token|authorization)$/i.test(key)) throw pageError();
    }
    next = link.slice(CANVAS_ORIGIN.length);
  }
  return next;
}

class CanvasReply {
  data: unknown = null;
  next: string = '';
}

export class CourseChoice {
  id: number = 0;
  name: string = '';
}

export class CanvasPreview {
  sourceKey: string = '';
  title: string = '';
  dueAt: string = '';
}

export class CanvasPageChoice {
  id: number = 0;
  title: string = '';
}

export class CanvasKnowledge {
  title: string = '';
  text: string = '';
  source: string = '';
}

export class CanvasReadSession {
  private session: rcp.Session;
  private accountId: number = 0;
  private offered: number[] = [];
  private pageCourse: number = 0;
  private offeredPages: number[] = [];

  constructor(token: string) {
    const parsed = parseCanvasPersonalTokenInput({ baseUrl: CANVAS_ORIGIN,token });
    if (!/^[A-Za-z0-9._~+\/=-]+$/.test(parsed.token)) throw Error('Canvas Token 格式无效。');
    this.session = rcp.createSession({
      requestConfiguration: {transfer:{autoRedirect:false,timeout:{connectMs:6000,transferMs:12000}}},
      headers: { 'Authorization': 'Bearer ' + parsed.token, 'Accept': 'application/json' }
    });
  }

  close(): void { this.session.close(); }

  private async json(path: string, endpoint: string = ''): Promise<CanvasReply> {
    // Only constants and validated nextPage() return values reach this method.
    let response: rcp.Response;
    try { response = await this.session.get(CANVAS_ORIGIN + path); }
    catch { throw Error('无法安全连接交大 Canvas，请检查网络后重试。'); }
    if (response.statusCode === 401 || response.statusCode === 403) throw Error('Canvas 未授权或 Token 无效。');
    if (response.statusCode === 429) throw Error('Canvas 请求过于频繁，请稍后重试。');
    if (response.statusCode !== 200 || !response.body || response.body.byteLength > 2097152) {
      throw Error('Canvas 返回非预期响应；未跟随跳转，也未写入数据。');
    }
    const text = response.toString();
    if (!text) throw Error('Canvas 未返回可读 JSON。');
    const reply = new CanvasReply();
    try { reply.data = JSON.parse(text); } catch { throw Error('Canvas 返回的不是课程接口 JSON。'); }
    if (endpoint) reply.next = nextPage(response.headers,endpoint);
    return reply;
  }

  private async collect(endpoint: string, initialQuery: string): Promise<unknown[]> {
    let path = endpoint + initialQuery;
    const seen = new Set<string>();
    const rows: unknown[] = [];
    for (let i = 0; i < MAX_PAGES; i++) {
      if (seen.has(path)) throw Error('Canvas 分页发生循环；读取不完整，未导入。');
      seen.add(path);
      const page = await this.json(path,endpoint);
      if (!Array.isArray(page.data) || page.data.length > 100) throw Error('Canvas 返回无效列表；未导入。');
      for (const value of page.data) rows.push(value);
      if (!page.next) return rows;
      path = page.next;
    }
    throw Error('Canvas 已达 8 页读取上限，结果不完整，未导入。');
  }

  async courses(): Promise<CourseChoice[]> {
    this.offered = [];
    this.pageCourse = 0;
    this.offeredPages = [];
    this.accountId = 0;
    const profile = (await this.json('/api/v1/users/self/profile')).data;
    if (typeof profile !== 'object' || profile === null || Array.isArray(profile)) throw Error('无法确认 Canvas 账号。');
    this.accountId = parseCanvasCourseId((profile as Record<string,unknown>).id);
    const rows = await this.collect('/api/v1/courses','?enrollment_state=active&per_page=100');
    const out: CourseChoice[] = [];
    for (const value of rows) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
      const r = value as Record<string,unknown>;
      if (typeof r.name !== 'string' || !r.name.trim() || typeof r.id !== 'number' || !Number.isSafeInteger(r.id) || r.id < 1) continue;
      const c = new CourseChoice();
      c.id = parseCanvasCourseId(r.id);
      c.name = r.name.trim().slice(0,140);
      if(!out.some(x=>x.id===c.id)) out.push(c);
    }
    this.offered = out.map(c=>c.id);
    return out;
  }

  private pagesEndpoint(courseId: number): string {
    const id = parseCanvasCourseId(courseId);
    if (this.accountId < 1 || !this.offered.includes(id)) throw Error('请先从本人课程列表选择一门课。');
    return '/api/v1/courses/' + id.toString() + '/pages';
  }

  async pages(courseId: number): Promise<CanvasPageChoice[]> {
    const endpoint = this.pagesEndpoint(courseId);
    this.pageCourse = 0;
    this.offeredPages = [];
    const rows = await this.collect(endpoint,'?published=true&per_page=100');
    const out: CanvasPageChoice[] = [];
    for (const value of rows) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
      const row = value as Record<string,unknown>;
      if (row.published !== true || row.locked_for_user === true ||
          typeof row.title !== 'string' || !row.title.trim() ||
          typeof row.page_id !== 'number' || !Number.isSafeInteger(row.page_id) || row.page_id < 1) continue;
      const page = new CanvasPageChoice();
      page.id = row.page_id;
      page.title = row.title.trim().slice(0,100);
      if (!out.some(p=>p.id===page.id)) out.push(page);
    }
    this.pageCourse = courseId;
    this.offeredPages = out.map(p=>p.id);
    return out;
  }

  async readPage(courseId: number, pageId: number): Promise<CanvasKnowledge> {
    const endpoint = this.pagesEndpoint(courseId);
    const id = parseCanvasCourseId(pageId);
    if (courseId !== this.pageCourse || !this.offeredPages.includes(id)) throw Error('请先从已列出的已发布页面中选择。');
    // Canvas documents page_id:<number>, which cannot be mistaken for a slug.
    const path = endpoint + '/page_id:' + id.toString();
    const value = (await this.json(path)).data;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error('Canvas 未返回页面。');
    const row = value as Record<string,unknown>;
    if (row.page_id !== id || row.published !== true || row.locked_for_user === true ||
        typeof row.title !== 'string' || !row.title.trim() || typeof row.body !== 'string' || row.body.length > 200000) {
      throw Error('页面未发布、无权限、数据不符或正文过大，未导入。');
    }
    const result = new CanvasKnowledge();
    result.text = extractKnowledgeText('html',row.body);
    if (!result.text.trim() || result.text.length > 40000 || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(result.text)) {
      throw Error('该页无可保存的纯文本或超过 40000 字符。');
    }
    result.title = row.title.trim().slice(0,80);
    result.source = CANVAS_ORIGIN + path;
    return result;
  }

  async assignments(courseId:number): Promise<CanvasPreview[]> {
    const id = parseCanvasCourseId(courseId);
    if (this.accountId < 1 || !this.offered.includes(id)) throw Error('请先从本人课程列表选择一门课。');
    const rows = await this.collect('/api/v1/courses/' + id.toString() + '/assignments','?per_page=100');
    const out: CanvasPreview[] = [];
    for (const value of rows) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
      const r = value as Record<string,unknown>;
      if (r.published === false || (typeof r.course_id === 'number' && r.course_id !== id) ||
          typeof r.name !== 'string' || !r.name.trim() || typeof r.id !== 'number' || !Number.isSafeInteger(r.id) || r.id < 1) continue;
      if(r.due_at !== null && r.due_at !== undefined &&
        (typeof r.due_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(r.due_at) ||
          !Number.isFinite(Date.parse(r.due_at)))) throw Error('Canvas 返回不受支持的截止时间。');
      const a = new CanvasPreview();
      a.sourceKey = this.accountId.toString() + ':' + id.toString() + ':' + r.id.toString();
      a.title = r.name.trim().slice(0,80);
      a.dueAt = typeof r.due_at === 'string' ? r.due_at : '';
      if(!out.some(x=>x.sourceKey===a.sourceKey)) out.push(a);
    }
    return out;
  }
}
