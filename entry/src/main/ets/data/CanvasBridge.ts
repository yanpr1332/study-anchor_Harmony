import { extractKnowledgeText } from '../vendor/desktop/knowledge-search-text';
import { CanvasCalendarRead, canvasCalendarBounds, canvasCalendarRow } from './CanvasCalendar';
import { validDay } from './WorkspaceModel';
import { localHtmlKnowledge } from './HtmlKnowledge';
import { rcp } from '@kit.RemoteCommunicationKit';
import { parseCanvasCourseId,parseCanvasPersonalTokenInput } from '../vendor/desktop/canvas-model';

export const CANVAS_ORIGIN = 'https://oc.sjtu.edu.cn';


const MAX_PAGES = 8;

function pageError(): Error {
  return Error('Canvas 分页链接不安全或无法识别；读取不完整，未导入。');
}

// Canvas returns absolute opaque navigation URLs. Treat the query as opaque
// after checking its keys; never copy a new host, path, or identity into GET.
function nextPage(headers: rcp.ResponseHeaders | undefined, endpoint: string, scope: string = ''): string {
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
      if (!/^[A-Za-z0-9_[\]-]+$/.test(key) || /^(?:access_token|as_user_id|oauth_token|authorization|student_id|user_id|only(?:\[\])?)$/i.test(key)) throw pageError();
    }
    if(scope) {
      const actual=query.split('&').map(s=>decodeURIComponent(s));
      const expected=scope.split('&').map(s=>decodeURIComponent(s));
      const remainder=actual.filter(s=>!expected.includes(s));
      if (expected.some(s=>actual.filter(v=>v===s).length!==1) ||
          remainder.length!==2 || remainder.filter(s=>s==='per_page=100').length!==1 ||
          remainder.filter(s=>/^page=[A-Za-z0-9._~+=-]{1,160}$/.test(s)).length!==1) throw pageError();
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

export class CanvasModuleChoice {
  id: number = 0;
  name: string = '';
}

export class CanvasModulePageChoice {
  itemId: number = 0;
  pageId: number = 0;
  title: string = '';
  slug: string = '';
}

function canvasRecord(value: unknown): Record<string,unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ?
    value as Record<string,unknown> : null;
}

function allowedTime(value: unknown, now: number, opens: boolean): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && (opens ? now >= time : now < time);
}

function notLocked(value: unknown): boolean { return value === false || value === undefined; }

function studentModuleState(state: unknown): boolean {
  return state === 'unlocked' || state === 'started' || state === 'completed';
}

function visibleModule(row: Record<string,unknown>, courseId: number, now: number): boolean {
  // For student role, Canvas omits the publication flag on its visible list.
  const studentOpen = studentModuleState(row.state);
  const hasPrerequisites = Array.isArray(row.prerequisite_module_ids) && row.prerequisite_module_ids.length > 0;
  return (row.course_id === undefined || row.course_id === courseId) &&
    (row.workflow_state === undefined || row.workflow_state === 'active') &&
    (row.published === true || (row.published === undefined && studentOpen)) &&
    (row.state === undefined || studentOpen) && notLocked(row.locked_for_user) &&
    (!hasPrerequisites || studentOpen) &&
    allowedTime(row.unlock_at,now,true) && allowedTime(row.lock_at,now,false);
}

function visibleModulePage(row: Record<string,unknown>, moduleId: number, courseId: number,
  sequential: boolean, studentOpen: boolean, now: number): boolean {
  const detail = canvasRecord(row.content_details);
  return row.module_id === moduleId && (row.course_id === undefined || row.course_id === courseId) &&
    row.type === 'Page' && (row.published === true || (row.published === undefined && studentOpen)) &&
    notLocked(row.locked_for_user) && notLocked(detail?.locked_for_user) &&
    (!sequential || row.locked_for_user === false || detail?.locked_for_user === false) &&
    (row.content_details === undefined || row.content_details === null || detail !== null) &&
    allowedTime(row.unlock_at,now,true) && allowedTime(row.lock_at,now,false) &&
    allowedTime(detail?.unlock_at,now,true) && allowedTime(detail?.lock_at,now,false);
}

export class CanvasKnowledge {
  title: string = '';
  text: string = '';
  source: string = '';
}

export class CanvasAnnouncement extends CanvasKnowledge {
  id: number = 0;
  postedAt: string = '';
}

export class CanvasAnnouncementList {
  entries: CanvasAnnouncement[] = [];
  skipped: number = 0;
}

function announcementInstant(value: unknown): number {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
      !validDay(value.slice(0,10))) return NaN;
  return Date.parse(value);
}

export class CanvasReadSession {
  private session: rcp.Session;
  private accountId: number = 0;
  private offered: number[] = [];
  private pageCourse: number = 0;
  private offeredPages: number[] = [];
  private moduleCourse: number = 0;
  private offeredModules: number[] = [];
  private activeModule: number = 0;
  private offeredModulePages: CanvasModulePageChoice[] = [];

  constructor(token: string) {
    const parsed = parseCanvasPersonalTokenInput({ baseUrl: CANVAS_ORIGIN,token });
    if (!/^[A-Za-z0-9._~+\/=-]+$/.test(parsed.token)) throw Error('Canvas Token 格式无效。');
    this.session = rcp.createSession({
      requestConfiguration: {transfer:{autoRedirect:false,timeout:{connectMs:6000,transferMs:12000}}},
      headers: { 'Authorization': 'Bearer ' + parsed.token, 'Accept': 'application/json' }
    });
  }

  close(): void { this.session.close(); }

  private async json(path: string, endpoint: string = '', scope: string = ''): Promise<CanvasReply> {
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
    if (endpoint) reply.next = nextPage(response.headers,endpoint,scope);
    return reply;
  }

  private async collect(endpoint: string, initialQuery: string, scope: string = ''): Promise<unknown[]> {
    let path = endpoint + initialQuery;
    const seen = new Set<string>();
    const rows: unknown[] = [];
    for (let i = 0; i < MAX_PAGES; i++) {
      if (seen.has(path)) throw Error('Canvas 分页发生循环；读取不完整，未导入。');
      seen.add(path);
      const page = await this.json(path,endpoint,scope);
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
    this.moduleCourse = 0;
    this.offeredModules = [];
    this.activeModule = 0;
    this.offeredModulePages = [];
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

  async readCourseCalendar(courseId: number,today: string): Promise<CanvasCalendarRead> {
    const id=parseCanvasCourseId(courseId);
    this.pagesEndpoint(id);
    const result=canvasCalendarBounds(today);
    const scope='type=event&context_codes%5B%5D=course_'+id.toString()+'&start_date='+result.from+'&end_date='+result.through;
    const rows=await this.collect('/api/v1/calendar_events','?'+scope+'&per_page=100',scope);
    const seen=new Set<string>();
    for(const row of rows) {
      const event=canvasCalendarRow(row,this.accountId,id,result.from,result.through);
      if(!event){result.skipped++;continue;}
      const previous=result.entries.find(v=>v.uid===event.uid);
      if(previous && JSON.stringify(previous)!==JSON.stringify(event)) throw Error('课程日历出现同 ID 冲突，未导入。');
      if(!seen.has(event.uid)){result.entries.push(event);seen.add(event.uid);}
    }
    result.entries.sort((a,b)=>a.day.localeCompare(b.day)||a.start-b.start||a.uid.localeCompare(b.uid));
    return result;
  }

  async announcements(courseId: number, now: number = Date.now()): Promise<CanvasAnnouncementList> {
    const id = parseCanvasCourseId(courseId);
    this.pagesEndpoint(id);
    const through = Math.floor(now / 1000) * 1000;
    const from = through - 30 * 86400000;
    if (!Number.isFinite(through) || !Number.isFinite(new Date(through).getTime()) ||
        !Number.isFinite(new Date(from).getTime())) throw Error('本机时钟无效，未读取课程公告。');
    const start = new Date(from).toISOString().replace('.000Z','Z');
    const end = new Date(through).toISOString().replace('.000Z','Z');
    const scope = 'context_codes%5B%5D=course_' + id.toString() + '&start_date=' + encodeURIComponent(start) +
      '&end_date=' + encodeURIComponent(end) + '&active_only=true';
    const rows = await this.collect('/api/v1/announcements','?'+scope+'&per_page=100',scope);
    const result = new CanvasAnnouncementList();
    let textSize = 0;
    for (const value of rows) {
      const row = canvasRecord(value);
      const posted = announcementInstant(row?.posted_at);
      if (!row || row.context_code !== 'course_' + id.toString() || !Number.isFinite(posted) || posted < from ||
          posted > through || row.published === false || row.is_announcement === false ||
          (row.workflow_state !== undefined && row.workflow_state !== 'active') ||
          !notLocked(row.locked_for_user) || !allowedTime(row.delayed_post_at,through,true) ||
          !allowedTime(row.unlock_at,through,true) || !allowedTime(row.lock_at,through,false) ||
          typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id < 1 ||
          typeof row.title !== 'string' || !row.title.trim() || /[\x00-\x1F\x7F]/.test(row.title) ||
          typeof row.message !== 'string' || !row.message.trim() || row.message.length > 131072) {
        result.skipped++;
        continue;
      }
      let text = '';
      try {
        text = /<[a-zA-Z!/]/.test(row.message) ? localHtmlKnowledge(row.message) :
          extractKnowledgeText('html',row.message);
      } catch {
        result.skipped++;
        continue;
      }
      if (!text.trim() || text.length > 40000 || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text)) {
        result.skipped++;
        continue;
      }
      const draft = new CanvasAnnouncement();
      draft.id = row.id;
      draft.title = '课程公告：' + row.title.trim().slice(0,75);
      draft.postedAt = new Date(posted).toISOString();
      draft.text = text;
      // Never use a server URL or contributor metadata as a request or citation.
      draft.source = CANVAS_ORIGIN + '/api/v1/courses/' + id.toString() + '/discussion_topics/' + row.id.toString();
      const previous = result.entries.find(entry=>entry.id===draft.id);
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(draft)) throw Error('课程公告出现同 ID 冲突，未导入。');
        continue;
      }
      textSize += text.length;
      if (result.entries.length >= 100 || textSize > 400000) throw Error('课程公告超出本次容量，未导入。');
      result.entries.push(draft);
    }
    result.entries.sort((a,b)=>b.postedAt.localeCompare(a.postedAt)||b.id-a.id);
    return result;
  }

  async readSyllabus(courseId: number): Promise<CanvasKnowledge> {
    const id=parseCanvasCourseId(courseId);
    if (this.accountId<1 || !this.offered.includes(id)) throw Error('请先从本人课程列表选择一门课。');
    const path='/api/v1/courses/'+id.toString()+'?include%5B%5D=syllabus_body';
    const row=canvasRecord((await this.json(path)).data);
    if (!row || row.id!==id || row.workflow_state==='deleted' ||
        typeof row.name!=='string' || !row.name.trim() || /[\x00-\x1F\x7F]/.test(row.name) ||
        typeof row.syllabus_body!=='string' || !row.syllabus_body.trim() || row.syllabus_body.length>131072) {
      throw Error('课程大纲为空、无权读取、课程不符或正文过大，未导入。');
    }
    const raw=row.syllabus_body;
    const text= /<[a-zA-Z!/]/.test(raw) ? localHtmlKnowledge(raw) : extractKnowledgeText('html',raw);
    if (!text.trim() || text.length>40000 || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text)) {
      throw Error('课程大纲没有可保存的文本或超过 40000 字符。');
    }
    const result=new CanvasKnowledge();
    result.title='课程大纲：'+row.name.trim().slice(0,75);
    result.text=text;
    result.source=CANVAS_ORIGIN+path;
    return result;
  }

  async readPage(courseId: number, pageId: number): Promise<CanvasKnowledge> {
    const endpoint = this.pagesEndpoint(courseId);
    const id = parseCanvasCourseId(pageId);
    if (courseId !== this.pageCourse || !this.offeredPages.includes(id)) throw Error('请先从已列出的已发布页面中选择。');
    return this.fetchPage(endpoint,id);
  }

  private async fetchPage(endpoint: string, id: number, slug: string = ''): Promise<CanvasKnowledge> {
    // Canvas documents page_id:<number>, which cannot be mistaken for a slug.
    const path = endpoint + '/page_id:' + id.toString();
    const value = (await this.json(path)).data;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error('Canvas 未返回页面。');
    const row = value as Record<string,unknown>;
    if (row.page_id !== id || (slug && row.url !== slug) || row.published !== true || !notLocked(row.locked_for_user) ||
        (slug && (!allowedTime(row.unlock_at,Date.now(),true) || !allowedTime(row.lock_at,Date.now(),false))) ||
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

  async modules(courseId: number): Promise<CanvasModuleChoice[]> {
    const course = parseCanvasCourseId(courseId);
    this.pagesEndpoint(course);
    this.moduleCourse = 0;
    this.offeredModules = [];
    this.activeModule = 0;
    this.offeredModulePages = [];
    const endpoint = '/api/v1/courses/' + course.toString() + '/modules';
    const rows = await this.collect(endpoint,'?per_page=100');
    const now = Date.now();
    const values: CanvasModuleChoice[] = [];
    for (const value of rows) {
      const row = canvasRecord(value);
      if (!row || !visibleModule(row,course,now) || typeof row.id !== 'number' ||
          !Number.isSafeInteger(row.id) || row.id < 1 || typeof row.name !== 'string' || !row.name.trim()) continue;
      const entry = new CanvasModuleChoice();
      entry.id = row.id;
      entry.name = row.name.trim().slice(0,100);
      if (!values.some(p=>p.id===entry.id)) values.push(entry);
    }
    this.moduleCourse = course;
    this.offeredModules = values.map(v=>v.id);
    return values;
  }

  private modulePath(course: number, module: number): string {
    this.pagesEndpoint(course);
    if (this.moduleCourse !== course || !this.offeredModules.includes(module)) {
      throw Error('请先从所选课程列出的可读模块中选择。');
    }
    return '/api/v1/courses/' + course.toString() + '/modules/' + module.toString();
  }

  private async readableModuleItems(course: number, module: number): Promise<CanvasModulePageChoice[]> {
    const path = this.modulePath(course,module);
    const info = canvasRecord((await this.json(path)).data);
    if (!info || info.id !== module || !visibleModule(info,course,Date.now())) {
      throw Error('该模块已锁定、未发布或不再属于所选课程。');
    }
    const rows = await this.collect(path + '/items','?include%5B%5D=content_details&per_page=100');
    const now = Date.now();
    if (!visibleModule(info,course,now)) throw Error('模块已超出可读取时段。');
    const values: CanvasModulePageChoice[] = [];
    for (const value of rows) {
      const row = canvasRecord(value);
      if (!row || !visibleModulePage(row,module,course,info.require_sequential_progress === true,studentModuleState(info.state),now) ||
          typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id < 1 ||
          typeof row.title !== 'string' || !row.title.trim() || typeof row.page_url !== 'string' ||
          !row.page_url.trim() || row.page_url.length > 512) continue;
      const item = new CanvasModulePageChoice();
      item.itemId = row.id;
      item.title = row.title.trim().slice(0,100);
      item.slug = row.page_url;
      if (values.some(v=>v.itemId===item.itemId && v.slug!==item.slug)) {
        throw Error('模块返回的页面标识不一致，未导入。');
      }
      if (!values.some(v=>v.itemId===item.itemId)) values.push(item);
    }
    return values;
  }

  async modulePages(courseId: number, moduleId: number): Promise<CanvasModulePageChoice[]> {
    const course = parseCanvasCourseId(courseId);
    const module = parseCanvasCourseId(moduleId);
    this.activeModule = 0;
    this.offeredModulePages = [];
    const items = await this.readableModuleItems(course,module);
    if (!items.length) return [];
    // Neither the server-provided item URL nor the page slug is used as a
    // request target. Match against the chosen course's published directory,
    // then use the canonical numeric Page ID for the final content request.
    const rows = await this.collect(this.pagesEndpoint(course),'?published=true&per_page=100');
    const ids = new Map<string,number>();
    const ambiguous = new Set<string>();
    for (const value of rows) {
      const row = canvasRecord(value);
      if (!row || row.published !== true || !notLocked(row.locked_for_user) ||
          (row.course_id !== undefined && row.course_id !== course) ||
          typeof row.url !== 'string' || typeof row.page_id !== 'number' ||
          !Number.isSafeInteger(row.page_id)||row.page_id<1) continue;
      const prior = ids.get(row.url);
      if (prior !== undefined && prior !== row.page_id) ambiguous.add(row.url);
      else ids.set(row.url,row.page_id);
    }
    const out: CanvasModulePageChoice[] = [];
    for (const item of items) {
      const id = ids.get(item.slug);
      if (id !== undefined && !ambiguous.has(item.slug)) {
        item.pageId = id;
        out.push(item);
      }
    }
    this.activeModule = module;
    // Keep a separate snapshot so a UI model cannot mutate the allow-list.
    this.offeredModulePages = out.map((item: CanvasModulePageChoice): CanvasModulePageChoice => {
      const saved = new CanvasModulePageChoice();
      saved.itemId = item.itemId;
      saved.pageId = item.pageId;
      saved.slug = item.slug;
      return saved;
    });
    return out;
  }

  async readModulePage(courseId: number, moduleId: number, itemId: number): Promise<CanvasKnowledge> {
    const course = parseCanvasCourseId(courseId);
    const module = parseCanvasCourseId(moduleId);
    const item = parseCanvasCourseId(itemId);
    this.modulePath(course,module);
    const saved = this.offeredModulePages.find(p=>p.itemId===item);
    if (module !== this.activeModule || !saved) throw Error('请先选择当前模块列出的已发布页面。');
    // Re-check module limits and item visibility immediately before reading.
    const live = await this.readableModuleItems(course,module);
    if (!live.some(p=>p.itemId===item && p.slug===saved.slug)) throw Error('该页面已锁定、已变更或不再可见。');
    return this.fetchPage(this.pagesEndpoint(course),saved.pageId,saved.slug);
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
