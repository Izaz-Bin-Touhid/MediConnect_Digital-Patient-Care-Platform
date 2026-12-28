import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import bcrypt from 'bcrypt';

Object.assign(process.env, {
  DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT ?? '55438',
  DB_USERNAME: 'postgres', DB_PASSWORD: 'disposable-local-test-only',
  DB_DATABASE: 'mediconnect_diagnostic_test', DB_SSL: 'false',
  JWT_SECRET: 'backend-integration-test-secret-only-000000000000',
  MAIL_ENABLED: 'false', PORT: '35999',
});
const { AppModule } = await import('../dist/app.module.js');
const { DatabaseExceptionFilter } = await import('../dist/common/filters/database-exception.filter.js');
const { HttpExceptionFilter } = await import('../dist/common/filters/http-exception.filter.js');
const { ResponseInterceptor } = await import('../dist/common/interceptors/response.interceptor.js');
const { Admins } = await import('../dist/admins/entities/admins.entity.js');
const { AuditLog } = await import('../dist/audit/entities/audit-log.entity.js');

await test('Full backend: patient, doctor, admin, coordinator and diagnostic centre', { timeout: 90000 }, async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    const adapter = app.get(HttpAdapterHost);
    app.useGlobalFilters(new HttpExceptionFilter(adapter), new DatabaseExceptionFilter(adapter));
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    const db = app.get(DataSource);
    await db.getRepository(Admins).save({ full_name: 'Initial Test Admin', email: 'root@example.com', phone: '01700000000', password: await bcrypt.hash('Test@12345', 10) });
    const http = request(app.getHttpServer());
    let checks = 0;
    async function api(method, path, body, token, expected = 200) {
      let req = http[method](path);
      if (token) req = req.set('Authorization', `Bearer ${token}`);
      if (body !== undefined) req = req.send(body);
      const res = await req;
      assert.equal(res.status, expected, `${method.toUpperCase()} ${path}: ${JSON.stringify(res.body)}`);
      checks++;
      if (expected < 300 && expected !== 204) assert.equal(res.body.success, true);
      return res.body;
    }
    let admin, patient, otherPatient, doctor, coordinator, center;
    let doctorId, profileId, coordinatorId, testId, requestId, taskId, bookingId, reportId, adviceId, followupId, reminderId;
    const caseId = 'CASEFLOW1';
    const futureDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    await t.test('real registration/login, profile submission and admin approval', async () => {
      admin = (await api('post', '/auth/admin/login', { email: 'root@example.com', password: 'Test@12345' })).data.access_token;
      for (const id of ['PATFLOW1', 'PATFLOW2']) {
        await api('post', '/auth/registration', { patientId: id, fullName: 'Workflow Patient '+id, email: id.toLowerCase()+'@example.com', phone: '01700000001', password: 'Test@12345' }, undefined, 201);
        const login = await api('post', '/auth/login', { patientId: id, password: 'Test@12345' });
        if (id === 'PATFLOW1') patient = login.data; else otherPatient = login.data;
      }
      const created = await api('post', '/doctors', { full_name: 'Workflow Doctor', email: 'flow-doctor@example.com', phone: '01700000002', password: 'Test@12345' }, undefined, 201);
      doctorId = created.data.doctor_id;
      doctor = (await api('post', '/auth/doctor/login', { email: 'flow-doctor@example.com', password: 'Test@12345' })).data.access_token;
      const profile = await api('post', '/doctors/profiles', { qualification: 'MBBS', specialization: 'Medicine', experience_years: 4, registration_no: 'FLOW-REG-001', supporting_documents: ['certificate.pdf'], consultation_fee: 700 }, doctor, 201);
      profileId = profile.data.profile_id;
      await api('post', '/doctors/profiles/'+profileId+'/submit', undefined, doctor, 201);
      await api('patch', '/admins/doctor-profiles/'+profileId+'/verification', { verification_status: 'APPROVED' }, admin);
      const verified = await api('get', '/doctors/verified');
      assert.ok(verified.data.some(row => row.doctor_id === doctorId));
      const coord = await api('post', '/coordinator/accounts', { fullName: 'Workflow Coordinator', email: 'flow-coord@example.com', phone: '01700000003', staffId: 'STAFF-FLOW', password: 'Test@12345' }, admin, 201);
      coordinatorId = coord.data.coordinatorId;
      coordinator = (await api('post', '/auth/coordinator/login', { email: 'flow-coord@example.com', password: 'Test@12345' })).data.access_token;
      await api('post', '/diagnostic-center', { centerId: 'DCFLOW1', centerName: 'Workflow Centre', email: 'flow-centre@example.com', phone: '01700000004', password: 'Test@12345', location: 'Dhaka' }, undefined, 201);
      await api('patch', '/admins/diagnostic-centers/DCFLOW1/verification', { status: 'approved' }, admin);
      center = (await api('post', '/auth/diagnostic-center/login', { email: 'flow-centre@example.com', password: 'Test@12345' })).data.access_token;
      const catalog = await api('post', '/diagnostic-center/tests', { name: 'CBC', price: 500 }, center, 201); testId = catalog.data.testId;
    });
    await t.test('draft case, blocked unpaid access, failed payment and successful payment', async () => {
      const created = await api('post', '/patient-cases', { caseId, caseCode: 'FLOW-CASE-001', doctorId, symptoms: 'Headache', duration: '2 days', age: 25, gender: 'Female' }, patient, 201);
      assert.equal(created.data.status, 'draft');
      await api('get', '/patient-cases/'+caseId, undefined, otherPatient, 404);
      await api('post', '/doctors/test-requests', { case_id: caseId, test_type: 'CBC' }, doctor, 409);
      await api('post', '/payments/demo', { paymentId: 'PAYFAIL1', caseId, result: 'failed' }, patient, 201);
      assert.equal((await api('get', '/patient-cases/'+caseId, undefined, patient)).data.status, 'draft');
      const paid = await api('post', '/payments/demo', { paymentId: 'PAYSUCC1', caseId, result: 'success' }, patient, 201);
      assert.equal(Number(paid.data.amount), 700);
      assert.equal((await api('get', '/patient-cases/'+caseId, undefined, patient)).data.status, 'submitted');
      await api('post', '/payments/demo', { paymentId: 'PAYDUPL1', caseId, result: 'success' }, patient, 409);
      await api('get', '/payments/PAYSUCC1', undefined, otherPatient, 404);
      await api('patch', '/patient-cases/'+caseId, { symptoms: 'Changed' }, patient, 409);
      const cases = await api('get', '/doctors/cases', undefined, doctor);
      assert.ok(cases.data.some(row => row.caseId === caseId));
    });
    await t.test('assignment, doctor request, consent, centre selection and booking', async () => {
      await api('patch', '/coordinator/cases/'+caseId+'/assignment', { coordinatorId }, admin);
      const created = await api('post', '/doctors/test-requests', { case_id: caseId, test_type: 'CBC', notes: 'Please arrange CBC' }, doctor, 201);
      requestId = created.data.request_id;
      const tasks = await api('get', '/coordinator/tasks', undefined, coordinator);
      taskId = tasks.data.find(row => row.requestId === requestId).taskId;
      await api('patch', '/coordinator/tasks/'+taskId+'/arrange', undefined, coordinator, 409);
      await api('patch', '/coordinator/tasks/'+taskId+'/decision', { decision: 'accepted' }, coordinator);
      await api('patch', '/coordinator/test-requests/'+requestId+'/center', { centerId: 'DCFLOW1' }, otherPatient, 404);
      await api('patch', '/coordinator/test-requests/'+requestId+'/center', { centerId: 'DCFLOW1' }, patient);
      await api('patch', '/coordinator/tasks/'+taskId+'/arrange', undefined, coordinator);
      const reqs = await api('get', '/diagnostic-center/test-requests', undefined, center);
      assert.ok(reqs.data.some(row => row.request_id === requestId));
      const booking = await api('post', '/diagnostic-center/bookings', { requestId, testId, scheduledAt: new Date(Date.now()+86400000).toISOString() }, center, 201);
      bookingId = booking.data.bookingId;
      await api('patch', '/diagnostic-center/bookings/'+bookingId, { status: 'in_progress' }, center);
    });
    await t.test('report verification, doctor visibility and patient advice publishing', async () => {
      const before = await api('get', '/coordinator/test-requests/'+requestId, undefined, doctor);
      assert.equal(before.data.report, null);
      const submitted = await api('post', '/diagnostic-center/test-requests/'+requestId+'/report', { result: 'CBC normal', reportFile: 'reports/cbc.pdf' }, center, 201);
      reportId = submitted.data.reportId;
      await api('patch', '/coordinator/tasks/'+taskId+'/report/forward', undefined, coordinator, 409);
      await api('patch', '/coordinator/tasks/'+taskId+'/report', { checkStatus: 'verified' }, coordinator);
      await api('patch', '/coordinator/tasks/'+taskId+'/report/forward', undefined, coordinator);
      const forwarded = await api('get', '/coordinator/test-requests/'+requestId, undefined, doctor);
      assert.equal(forwarded.data.report.reportId, reportId);
      const advice = await api('post', '/doctors/advice', { case_id: caseId, advice_note: 'Follow up in seven days' }, doctor, 201);
      adviceId = advice.data.advice_id;
      assert.equal((await api('get', '/patient-cases/'+caseId+'/advice', undefined, patient)).data.length, 0);
      await api('post', '/doctors/advice/'+adviceId+'/publish', undefined, doctor, 201);
      const visible = await api('get', '/patient-cases/'+caseId+'/advice', undefined, patient);
      assert.equal(visible.data[0].advice_id, adviceId);
      assert.equal((await api('get', '/patient-cases/'+caseId, undefined, patient)).data.status, 'ADVICE_GIVEN');
      await api('patch', '/doctors/advice/'+adviceId, { advice_note: 'Changed after publication' }, doctor, 409);
      await api('get', '/patient-cases/'+caseId+'/advice', undefined, otherPatient, 404);
    });
    await t.test('follow-up, reminder status, patient visibility and completion outcome', async () => {
      const follow = await api('post', '/coordinator/follow-ups', { caseId, followupDate: futureDate, followupTime: '09:00', note: 'Review progress' }, coordinator, 201);
      followupId = follow.data.followupId;
      const reminder = await api('post', '/coordinator/follow-ups/'+followupId+'/reminders', { message: 'Your follow-up is scheduled' }, coordinator, 201);
      reminderId = reminder.data.reminderId;
      const path = '/coordinator/follow-ups/'+followupId+'/reminders/'+reminderId;
      await api('patch', path, { responseStatus: 'acknowledged' }, coordinator, 409);
      await api('patch', path, { responseStatus: 'sent' }, coordinator);
      const reminders = await api('get', '/coordinator/patient/reminders', undefined, patient);
      assert.ok(reminders.data.some(row => row.reminderId === reminderId));
      assert.equal((await api('get', '/coordinator/patient/reminders', undefined, otherPatient)).data.length, 0);
      await api('patch', '/coordinator/follow-ups/'+followupId, { status: 'completed' }, coordinator, 400);
      const completed = await api('patch', '/coordinator/follow-ups/'+followupId, { status: 'completed', outcome: 'Patient improving' }, coordinator);
      assert.equal(completed.data.status, 'completed');
      await api('post', '/coordinator/follow-ups/'+followupId+'/reminders', { message: 'Late reminder' }, coordinator, 409);
    });
    await t.test('pagination, role denial, audit records, admin summary and logout', async () => {
      await api('get', '/patient-cases?page=0', undefined, patient, 400);
      await api('get', '/admins/summary', undefined, patient, 403);
      const summary = await api('get', '/admins/summary', undefined, admin);
      assert.equal(summary.data.payments.mode, 'demo');
      assert.equal(summary.data.cases.total, 1);
      assert.ok(await db.getRepository(AuditLog).count() > 10);
      await api('post', '/auth/coordinator/logout', undefined, coordinator);
      await api('get', '/coordinator/profile', undefined, coordinator, 401);
    });
    await t.test('emails ignore letter case for registration, update and login', async () => {
      await api('post', '/auth/doctor/login', { email: 'Flow-Doctor@Example.com', password: 'Test@12345' });
      await api('post', '/auth/admin/login', { email: 'ROOT@example.com', password: 'Test@12345' });
      await api('post', '/doctors', { full_name: 'Copy Doctor', email: 'FLOW-doctor@example.com', phone: '01700000002', password: 'Test@12345' }, undefined, 409);
      await api('post', '/auth/registration', { patientId: 'PATFLOW3', fullName: 'Copy Patient', email: 'PATFLOW1@example.com', phone: '01700000001', password: 'Test@12345' }, undefined, 409);
      await api('patch', '/patients/updatePatientPartially/PATFLOW2', { email: 'PATFLOW1@example.com' }, otherPatient, 409);
      assert.equal((await api('patch', '/patients/updatePatientPartially/PATFLOW2', { email: 'New.Mail@Example.com' }, otherPatient)).data.email, 'new.mail@example.com');
      assert.equal((await api('patch', '/doctors/'+doctorId, { email: 'Flow-Doctor2@Example.com' }, doctor)).data.email, 'flow-doctor2@example.com');
      await api('patch', '/doctors/'+doctorId, { phone: '01700000009' }, doctor);
      await api('post', '/auth/doctor/login', { email: 'flow-doctor2@example.com', password: 'Test@12345' });
      const updated = await api('patch', '/admins/me', { email: 'Root2@Example.com' }, admin);
      assert.equal(updated.data.email, 'root2@example.com');
      assert.equal(updated.data.password, undefined);
    });
    await t.test('a case needs a doctor with an approved profile', async () => {
      const created = await api('post', '/doctors', { full_name: 'Unapproved Doctor', email: 'unapproved@example.com', phone: '01700000005', password: 'Test@12345' }, undefined, 201);
      await api('post', '/patient-cases', { caseId: 'CASEFLOW2', caseCode: 'FLOW-CASE-002', doctorId: created.data.doctor_id, symptoms: 'Headache', duration: '2 days', age: 25, gender: 'Female' }, patient, 409);
      await api('get', '/patient-cases/CASEFLOW2', undefined, patient, 404);
    });
    await t.test('new follow-up slots must be in the future', async () => {
      coordinator = (await api('post', '/auth/coordinator/login', { email: 'flow-coord@example.com', password: 'Test@12345' })).data.access_token;
      const slot = { caseId, followupDate: '2001-01-01', followupTime: '09:00', note: 'Old date' };
      await api('post', '/coordinator/follow-ups', slot, coordinator, 400);
      const follow = await api('post', '/coordinator/follow-ups', { ...slot, followupDate: futureDate }, coordinator, 201);
      const path = '/coordinator/follow-ups/'+follow.data.followupId;
      await api('patch', path, { followupDate: '2001-01-01' }, coordinator, 400);
      await db.query('UPDATE "FOLLOWUP_SCHEDULE" SET followup_date = $1 WHERE followup_id = $2', ['2001-01-01', follow.data.followupId]);
      await api('patch', path, { status: 'completed', outcome: 'Seen late' }, coordinator);
    });
    await t.test('changing a password ends older sessions without exposing the hash', async () => {
      for (const token of [patient, doctor, admin]) {
        const me = await api('get', '/auth/me', undefined, token);
        assert.equal(me.data.password, undefined);
        assert.equal(me.data.pwd, undefined);
      }
      await api('patch', '/auth/change-password', { oldPassword: 'Test@12345', newPassword: 'Fresh@12345' }, patient);
      await api('patch', '/doctors/me/password', { current_password: 'Test@12345', new_password: 'Fresh@12345' }, doctor);
      await api('patch', '/admins/me/password', { current_password: 'Test@12345', new_password: 'Fresh@12345' }, admin);
      for (const token of [patient, doctor, admin]) await api('get', '/auth/me', undefined, token, 401);
      patient = (await api('post', '/auth/login', { patientId: 'PATFLOW1', password: 'Fresh@12345' })).data;
      doctor = (await api('post', '/auth/doctor/login', { email: 'flow-doctor2@example.com', password: 'Fresh@12345' })).data.access_token;
      admin = (await api('post', '/auth/admin/login', { email: 'root2@example.com', password: 'Fresh@12345' })).data.access_token;
      for (const token of [patient, doctor, admin]) await api('get', '/auth/me', undefined, token);
    });
    await t.test('repeated failed logins are limited per account', async () => {
      const wrong = { email: 'root2@example.com', password: 'Wrong@12345' };
      for (let i = 0; i < 4; i++) await api('post', '/auth/admin/login', wrong, undefined, 401);
      await api('post', '/auth/admin/login', { ...wrong, password: 'Fresh@12345' });
      const results = await Promise.all(Array.from({ length: 12 }, () => http.post('/auth/admin/login').send(wrong)));
      assert.equal(results.filter(res => res.status === 401).length, 5);
      assert.equal(results.filter(res => res.status === 429).length, 7);
      await api('post', '/auth/admin/login', { email: 'ROOT2@example.com', password: 'Fresh@12345' }, undefined, 429);
      await api('post', '/auth/doctor/login', { email: 'flow-doctor2@example.com', password: 'Fresh@12345' });
    });
    await t.test('admin lists cases and finds those without a coordinator', async () => {
      await api('post', '/patient-cases', { caseId: 'CASEFLOW3', caseCode: 'FLOW-CASE-003', doctorId, symptoms: 'Private detail', duration: '1 day', age: 25, gender: 'Female' }, patient, 201);
      const all = await api('get', '/admins/cases?limit=1', undefined, admin);
      assert.equal(all.meta.total, 2);
      assert.equal(all.data.length, 1);
      const free = await api('get', '/admins/cases?unassigned=true&status=draft', undefined, admin);
      assert.deepEqual(free.data.map(row => row.caseId), ['CASEFLOW3']);
      assert.equal(free.data[0].symptoms, undefined);
      const taken = await api('get', '/admins/cases?unassigned=false', undefined, admin);
      assert.deepEqual(taken.data.map(row => row.caseId), [caseId]);
      assert.equal(taken.data[0].coordinator.coordinatorId, coordinatorId);
      assert.equal(JSON.stringify(taken.data).includes('$2'), false);
      await api('get', '/admins/cases?status=unknown', undefined, admin, 400);
      await api('get', '/admins/cases', undefined, coordinator, 403);
    });
    await t.test('only a finished case can be completed, and it then stays closed', async () => {
      const path = '/coordinator/cases/'+caseId+'/complete';
      await api('patch', path, undefined, doctor, 403);
      await api('patch', path, undefined, admin, 403);
      await api('patch', '/coordinator/cases/CASEFLOW3/complete', undefined, coordinator, 404);
      await api('post', '/coordinator/accounts', { fullName: 'Second Coordinator', email: 'coord2@example.com', phone: '01700000006', staffId: 'STAFF-2', password: 'Test@12345' }, admin, 201);
      const second = (await api('post', '/auth/coordinator/login', { email: 'coord2@example.com', password: 'Test@12345' })).data.access_token;
      await api('patch', path, undefined, second, 404);

      await db.query('UPDATE "PATIENT_CASE" SET status = $1 WHERE case_id = $2', ['submitted', caseId]);
      await api('patch', path, undefined, coordinator, 409);
      await db.query('UPDATE "PATIENT_CASE" SET status = $1 WHERE case_id = $2', ['ADVICE_GIVEN', caseId]);

      const extra = await api('post', '/doctors/test-requests', { case_id: caseId, test_type: 'X-ray' }, doctor, 201);
      await api('patch', path, undefined, coordinator, 409);
      const task = (await api('get', '/coordinator/tasks', undefined, coordinator)).data.find(row => row.requestId === extra.data.request_id);
      await api('patch', '/coordinator/tasks/'+task.taskId+'/decision', { decision: 'declined' }, coordinator);

      const slot = { caseId, followupDate: futureDate, followupTime: '09:00', note: 'Last check' };
      const open = await api('post', '/coordinator/follow-ups', slot, coordinator, 201);
      await api('patch', path, undefined, coordinator, 409);
      await api('patch', '/coordinator/follow-ups/'+open.data.followupId, { status: 'cancelled' }, coordinator);

      // Closing and scheduling together must never leave a closed case with an open follow-up.
      const [closing, scheduling] = await Promise.all([
        http.patch(path).set('Authorization', `Bearer ${coordinator}`),
        http.post('/coordinator/follow-ups').set('Authorization', `Bearer ${coordinator}`).send(slot),
      ]);
      assert.deepEqual([closing.status, scheduling.status].sort(), closing.status === 200 ? [200, 409] : [201, 409]);
      if (scheduling.status === 201) {
        await api('patch', '/coordinator/follow-ups/'+scheduling.body.data.followupId, { status: 'cancelled' }, coordinator);
        await api('patch', path, undefined, coordinator);
      }

      await api('patch', path, undefined, coordinator, 409);
      assert.equal((await api('get', '/patient-cases/'+caseId, undefined, patient)).data.status, 'closed');
      assert.equal((await api('get', '/patients/dashboard', undefined, patient)).data.closedCases, 1);
      await api('post', '/coordinator/follow-ups', slot, coordinator, 409);
      await api('patch', '/coordinator/follow-ups/'+open.data.followupId, { status: 'scheduled' }, coordinator, 409);
      await api('post', '/doctors/test-requests', { case_id: caseId, test_type: 'CBC' }, doctor, 409);
      await api('post', '/coordinator/cases/'+caseId+'/test-requests', { testType: 'CBC', notes: 'Again' }, doctor, 409);
      await api('post', '/doctors/advice', { case_id: caseId, advice_note: 'More' }, doctor, 409);
      await api('patch', '/coordinator/cases/'+caseId+'/assignment', { coordinatorId }, admin, 409);
      const closed = await db.getRepository(AuditLog).findOneBy({ entity: 'PATIENT_CASE', entityId: caseId, action: 'PATCH', role: 'coordinator' });
      assert.ok(closed);
      console.log(`Verified HTTP requests: ${checks}`);
    });
  } finally { await app.close(); }
});
