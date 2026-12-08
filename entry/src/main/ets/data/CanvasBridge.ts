import { rcp } from '@kit.RemoteCommunicationKit';
import { parseCanvasCourseId,parseCanvasPersonalTokenInput } from '../vendor/desktop/canvas-model';

export const CANVAS_ORIGIN = 'https://oc.sjtu.edu.cn';

export class CourseChoice {
  id: number = 0;
  name: string = '';
}

export class CanvasPreview {
  sourceKey: string = '';
  title: string = '';
  dueAt: string = '';
}

export class CanvasReadSession {
  private session: rcp.Session;
  private accountId: number = 0;
  private offered: number[] = [];

  constructor(token: string) {
    const parsed = parseCanvasPersonalTokenInput({ baseUrl: CANVAS_ORIGIN,token });
    if (!/^[A-Za-z0-9._~+\/=-]+$/.test(parsed.token)) throw Error('Canvas Token 格式无效。');
    this.session = rcp.createSession({
      requestConfiguration: {transfer:{autoRedirect:false,timeout:{connectMs:6000,transferMs:12000}}},
      headers: { 'Authorization': 'Bearer ' + parsed.token, 'Accept': 'application/json' }
    });
  }

  close(): void { this.session.close(); }

  private async json(path:string): Promise<unknown> {
    if (!/^\/api\/v1\/(?:users\/self\/profile|courses\?enrollment_state=active&per_page=100|courses\/[1-9][0-9]*\/assignments\?per_page=100)$/.test(path)) {
      throw Error('未允许的 Canvas 读取路径。');
    }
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
    try { return JSON.parse(text); } catch { throw Error('Canvas 返回的不是课程接口 JSON。'); }
  }

  async courses(): Promise<CourseChoice[]> {
    const profile = await this.json('/api/v1/users/self/profile');
    if (typeof profile !== 'object' || profile === null || Array.isArray(profile)) throw Error('无法确认 Canvas 账号。');
    this.accountId = parseCanvasCourseId((profile as Record<string,unknown>).id);
    const rows = await this.json('/api/v1/courses?enrollment_state=active&per_page=100');
    if (!Array.isArray(rows) || rows.length > 100) throw Error('Canvas 返回无效课程列表。');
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

  async assignments(courseId:number): Promise<CanvasPreview[]> {
    const id = parseCanvasCourseId(courseId);
    if (this.accountId < 1 || !this.offered.includes(id)) throw Error('请先从本人课程列表选择一门课。');
    const rows = await this.json('/api/v1/courses/' + id.toString() + '/assignments?per_page=100');
    if (!Array.isArray(rows) || rows.length > 100) throw Error('Canvas 返回无效作业列表。');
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
