import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { UploadSseEvent } from '@groweasy/shared';
import { createApp } from '../../src/app.js';

function parseSseEvents(rawBody: string): UploadSseEvent[] {
  return rawBody
    .split('\n\n')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.startsWith('data:'))
    .map((chunk) => JSON.parse(chunk.slice('data:'.length).trim()) as UploadSseEvent);
}

const app = createApp();

describe('POST /api/upload', () => {
  it('streams SSE progress events and a final "done" event with extracted CRM records', async () => {
    const csv =
      'Full Name,Contact No.,E-Mail ID,Remarks\n' +
      'Rahul Mehta,9988776655,rahul@example.com,Wants a 2BHK\n' +
      'No Contact,,,\n';

    const response = await request(app)
      .post('/api/upload')
      .attach('file', Buffer.from(csv), { filename: 'leads.csv', contentType: 'text/csv' })
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);

    const events = parseSseEvents(response.text);
    const eventTypes = events.map((e) => e.type);

    expect(eventTypes[0]).toBe('parsing');
    expect(eventTypes).toContain('batches:planned');
    expect(eventTypes).toContain('done');

    const doneEvent = events.find((e) => e.type === 'done');
    expect(doneEvent?.type).toBe('done');
    if (doneEvent?.type === 'done') {
      expect(doneEvent.payload.records).toHaveLength(1);
      expect(doneEvent.payload.records[0]?.name).toBe('Rahul Mehta');
      expect(doneEvent.payload.skipped).toHaveLength(1);
      expect(doneEvent.payload.stats.totalRows).toBe(2);
    }
  });

  it('rejects a request with no file attached', async () => {
    const response = await request(app).post('/api/upload').expect(400);
    expect(response.body).toMatchObject({ success: false, error: { code: 'NO_FILE_UPLOADED' } });
  });

  it('rejects a non-CSV file', async () => {
    const response = await request(app)
      .post('/api/upload')
      .attach('file', Buffer.from('not a csv'), { filename: 'notes.txt', contentType: 'application/json' })
      .expect(415);

    expect(response.body).toMatchObject({ success: false, error: { code: 'UNSUPPORTED_FILE_TYPE' } });
  });

  it('emits an SSE error event for a structurally empty CSV instead of crashing the stream', async () => {
    const response = await request(app)
      .post('/api/upload')
      .attach('file', Buffer.from('name,email\n'), { filename: 'empty.csv', contentType: 'text/csv' })
      .expect(200);

    const events = parseSseEvents(response.text);
    expect(events.some((e) => e.type === 'error' && e.code === 'EMPTY_CSV')).toBe(true);
  });
});
