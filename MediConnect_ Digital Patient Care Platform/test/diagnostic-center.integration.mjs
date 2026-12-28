import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';

// Always use a disposable loopback database, never the application's .env target.
Object.assign(process.env, {
  DB_HOST: '127.0.0.1',
  DB_PORT: process.env.TEST_DB_PORT ?? '55438',
  DB_USERNAME: 'postgres',
  DB_PASSWORD: 'disposable-local-test-only',
  DB_DATABASE: 'mediconnect_diagnostic_test',
  DB_SSL: 'false',
  JWT_SECRET: 'diagnostic-integration-test-secret-only-0000000000',
  MAIL_ENABLED: 'false',
  PORT: '35999',
});
const { AppModule } = await import('../dist/app.module.js');
const { DatabaseExceptionFilter } =
  await import('../dist/common/filters/database-exception.filter.js');
const { Admins } = await import('../dist/admins/entities/admins.entity.js');
const { Patients } =
  await import('../dist/patient/entities/patients.entity.js');
const { Doctors } = await import('../dist/doctors/entities/doctors.entity.js');
const { PatientCases } =
  await import('../dist/patient/entities/patient-cases.entity.js');
const { CoordinatorProfile } =
  await import('../dist/coordinator/entities/coordinator-profile.entity.js');
const { TestRequest } =
  await import('../dist/doctors/entities/test-request.entity.js');
const { passwordFingerprint } =
  await import('../dist/auth/password-fingerprint.js');
const { DiagnosticCenter } =
  await import('../dist/diagnostic-center/entities/diagnostic-center-profile.entity.js');
const { DiagnosticBooking } =
  await import('../dist/diagnostic-center/entities/diagnostic-booking.entity.js');
const { DiagnosticReport } =
  await import('../dist/diagnostic-center/entities/diagnostic-report.entity.js');
const { CoordinationTask } =
  await import('../dist/coordinator/entities/coordination-task.entity.js');
const { DiagnosticCenter1796500000000 } =
  await import('../dist/database/migrations/1796500000000-diagnostic-center.js');

await test(
  'Diagnostic centre API and existing coordinator workflow',
  { timeout: 60000 },
  async (t) => {
    const app = await NestFactory.create(AppModule, { logger: false });
    try {
      app.useGlobalPipes(
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
        }),
      );
      app.useGlobalFilters(
        new DatabaseExceptionFilter(app.get(HttpAdapterHost)),
      );
      await app.init();
      const db = app.get(DataSource);
      const jwt = app.get(JwtService);
      const hash = await bcrypt.hash('Test@12345', 10);
      const admin = await db
        .getRepository(Admins)
        .save({
          full_name: 'Test Admin',
          email: 'admin@diagnostic.test',
          phone: '01700000000',
          password: hash,
        });
      const doctor = await db
        .getRepository(Doctors)
        .save({
          full_name: 'Test Doctor',
          email: 'doctor@diagnostic.test',
          phone: '01700000001',
          password: hash,
        });
      await db
        .getRepository(Patients)
        .save({
          patientId: 'PATTEST1',
          fullName: 'Test Patient',
          email: 'patient@diagnostic.test',
          phone: '01700000002',
          password: hash,
        });
      await db
        .getRepository(CoordinatorProfile)
        .save({
          coordinatorId: 'COORDTEST',
          adminId: admin.admin_id,
          fullName: 'Test Coordinator',
          email: 'coord@diagnostic.test',
          phone: '01700000003',
          password: hash,
          staffId: 'TESTSTAFF',
        });
      await db
        .getRepository(PatientCases)
        .save({
          caseId: 'CASETEST',
          caseCode: 'CASE-TEST',
          patient: { patientId: 'PATTEST1' },
          doctorId: doctor.doctor_id,
          coordinatorId: 'COORDTEST',
          symptoms: 'Test',
          duration: '1 day',
          age: 25,
          gender: 'other',
          status: 'active',
        });
      const token = (payload) =>
        jwt.signAsync(payload, { secret: process.env.JWT_SECRET });
      const adminToken = await token({
        sub: admin.admin_id,
        role: 'ADMIN',
        pwd: passwordFingerprint(hash),
      });
      const coordToken = await token({
        id: 'COORDTEST',
        role: 'coordinator',
        tokenVersion: 0,
      });
      const patientToken = await token({
        id: 'PATTEST1',
        role: 'patient',
        pwd: passwordFingerprint(hash),
      });
      const http = request(app.getHttpServer());
      const call = (method, path, body, bearer) => {
        let req = http[method](path);
        if (bearer) req = req.set('Authorization', `Bearer ${bearer}`);
        return body === undefined ? req : req.send(body);
      };
      const centerBody = (id) => ({
        centerId: id,
        centerName: 'Diagnostic ' + id,
        email: id.toLowerCase() + '@diagnostic.test',
        phone: '01700000004',
        location: 'Dhaka',
        password: 'Test@12345',
      });
      let aToken, bToken, testId, bookingId, requestId, taskId, reportId;
      await t.test(
        'registration hashes password and stays pending; input cannot approve itself',
        async () => {
          const res = await call(
            'post',
            '/diagnostic-center',
            centerBody('CENTESTA'),
          );
          assert.equal(res.status, 201);
          assert.equal(res.body.password, undefined);
          assert.equal(res.body.approvalStatus, 'pending');
          const saved = await db
            .getRepository(DiagnosticCenter)
            .findOne({
              where: { centerId: 'CENTESTA' },
              select: { password: true },
            });
          assert.equal(
            await bcrypt.compare('Test@12345', saved.password),
            true,
          );
          assert.equal(
            (
              await call('post', '/diagnostic-center', {
                ...centerBody('CENTESTX'),
                approvalStatus: 'approved',
              })
            ).status,
            400,
          );
          assert.equal(
            (await call('post', '/diagnostic-center', centerBody('CENTESTA')))
              .status,
            409,
          );
          assert.equal(
            (
              await call('post', '/auth/diagnostic-center/login', {
                email: centerBody('CENTESTA').email,
                password: 'Test@12345',
              })
            ).status,
            401,
          );
        },
      );
      await t.test(
        'admin approval, diagnostic login and role boundaries',
        async () => {
          assert.equal(
            (await call('get', '/diagnostic-center/me')).status,
            401,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/me',
                undefined,
                patientToken,
              )
            ).status,
            403,
          );
          for (const id of ['CENTESTA', 'CENTESTB']) {
            if (id === 'CENTESTB')
              assert.equal(
                (await call('post', '/diagnostic-center', centerBody(id)))
                  .status,
                201,
              );
            assert.equal(
              (
                await call(
                  'patch',
                  '/admins/diagnostic-centers/' + id + '/verification',
                  { status: 'approved' },
                  patientToken,
                )
              ).status,
              403,
            );
            assert.equal(
              (
                await call(
                  'patch',
                  '/admins/diagnostic-centers/' + id + '/verification',
                  { status: 'approved' },
                  adminToken,
                )
              ).status,
              200,
            );
          }
          const login = await call('post', '/auth/diagnostic-center/login', {
            email: centerBody('CENTESTA').email,
            password: 'Test@12345',
          });
          assert.equal(login.status, 200);
          aToken = login.body.access_token;
          bToken = (
            await call('post', '/auth/diagnostic-center/login', {
              email: centerBody('CENTESTB').email,
              password: 'Test@12345',
            })
          ).body.access_token;
          assert.equal(
            (await call('get', '/diagnostic-center/me', undefined, aToken)).body
              .password,
            undefined,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/me',
                { centerName: 'Updated Diagnostic' },
                aToken,
              )
            ).body.centerName,
            'Updated Diagnostic',
          );
          assert.equal(
            (
              await call(
                'get',
                '/admins/diagnostic-centers',
                undefined,
                adminToken,
              )
            ).body.total,
            2,
          );
          assert.equal(
            (await call('get', '/diagnostic-centers', undefined, patientToken))
              .body.total,
            2,
          );
        },
      );
      await t.test(
        'catalogue validation, ownership and patient directory',
        async () => {
          assert.equal(
            (
              await call(
                'post',
                '/diagnostic-center/tests',
                { name: 'CBC', price: -1 },
                aToken,
              )
            ).status,
            400,
          );
          const res = await call(
            'post',
            '/diagnostic-center/tests',
            { name: 'CBC', price: 500 },
            aToken,
          );
          assert.equal(res.status, 201);
          testId = res.body.testId;
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/tests/' + testId,
                { price: 600 },
                bToken,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/tests/' + testId,
                { price: 600 },
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-centers/CENTESTA/tests',
                undefined,
                patientToken,
              )
            ).body.total,
            1,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/tests?page=0',
                undefined,
                aToken,
              )
            ).status,
            400,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/tests/' + testId,
                { isActive: false },
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-centers/CENTESTA/tests',
                undefined,
                patientToken,
              )
            ).body.total,
            0,
          );
          await call(
            'patch',
            '/diagnostic-center/tests/' + testId,
            { isActive: true },
            aToken,
          );
        },
      );
      await t.test(
        'booking requires own arranged request; duplicates, cancellation and rescheduling',
        async () => {
          const req = await db
            .getRepository(TestRequest)
            .save({
              request_code: 'DIAG-TEST',
              case_id: 'CASETEST',
              center_id: 'CENTESTA',
              test_type: 'CBC',
              patient_decision: 'accepted',
              status: 'accepted',
            });
          requestId = req.request_id;
          const task = await db
            .getRepository(CoordinationTask)
            .save({ requestId, note: 'Integration test' });
          taskId = task.taskId;
          const body = {
            requestId,
            testId,
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
          };
          assert.equal(
            (await call('post', '/diagnostic-center/bookings', body, aToken))
              .status,
            409,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/coordinator/tasks/' + taskId + '/arrange',
                undefined,
                coordToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await call('post', '/diagnostic-center/bookings', body, bToken))
              .status,
            404,
          );
          assert.equal(
            (
              await call(
                'post',
                '/diagnostic-center/bookings',
                { ...body, scheduledAt: '2020-01-01T00:00:00Z' },
                aToken,
              )
            ).status,
            400,
          );
          const res = await call(
            'post',
            '/diagnostic-center/bookings',
            body,
            aToken,
          );
          assert.equal(res.status, 201);
          bookingId = res.body.bookingId;
          assert.equal(
            (await call('post', '/diagnostic-center/bookings', body, aToken))
              .status,
            409,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/bookings/' + bookingId,
                undefined,
                bToken,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/test-requests/' + requestId,
                undefined,
                bToken,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/test-requests',
                undefined,
                aToken,
              )
            ).body.length,
            1,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/bookings/' + bookingId,
                { status: 'cancelled' },
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'post',
                '/diagnostic-center/test-requests/' + requestId + '/report',
                { result: 'Normal', reportFile: 'test.pdf' },
                aToken,
              )
            ).status,
            409,
          );
          const rebook = await call(
            'post',
            '/diagnostic-center/bookings',
            body,
            aToken,
          );
          assert.equal(rebook.status, 201);
          assert.equal(rebook.body.bookingId, bookingId);
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/bookings/' + bookingId,
                { status: 'in_progress' },
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/bookings/' + bookingId,
                { scheduledAt: body.scheduledAt },
                aToken,
              )
            ).status,
            409,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/bookings',
                undefined,
                aToken,
              )
            ).body.total,
            1,
          );
        },
      );
      await t.test(
        'simultaneous booking requests create only one booking',
        async () => {
          const req = await db
            .getRepository(TestRequest)
            .save({
              request_code: 'DIAG-RACE',
              case_id: 'CASETEST',
              center_id: 'CENTESTA',
              test_type: 'CBC',
              patient_decision: 'accepted',
              status: 'arranged',
            });
          const body = {
            requestId: req.request_id,
            testId,
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
          };
          const responses = await Promise.all([
            call('post', '/diagnostic-center/bookings', body, aToken),
            call('post', '/diagnostic-center/bookings', body, aToken),
          ]);
          assert.deepEqual(
            responses.map((res) => res.status).sort(),
            [201, 409],
          );
          assert.equal(
            await db
              .getRepository(DiagnosticBooking)
              .count({ where: { requestId: req.request_id } }),
            1,
          );
        },
      );
      await t.test(
        'report submission, rejection, resubmission, verification and forwarding',
        async () => {
          const body = { result: 'Normal CBC', reportFile: 'reports/test.pdf' };
          assert.equal(
            (
              await call(
                'post',
                '/diagnostic-center/test-requests/' + requestId + '/report',
                body,
                bToken,
              )
            ).status,
            404,
          );
          const res = await call(
            'post',
            '/diagnostic-center/test-requests/' + requestId + '/report',
            body,
            aToken,
          );
          assert.equal(res.status, 201);
          reportId = res.body.reportId;
          assert.equal(
            (await db.getRepository(DiagnosticBooking).findOneBy({ bookingId }))
              .status,
            'completed',
          );
          assert.equal(
            (await call('get', '/diagnostic-center/reports', undefined, aToken))
              .body.total,
            1,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/reports/' + reportId,
                undefined,
                bToken,
              )
            ).status,
            404,
          );
          assert.equal(
            (
              await call(
                'get',
                '/diagnostic-center/reports/' + reportId,
                undefined,
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'post',
                '/diagnostic-center/test-requests/' + requestId + '/report',
                body,
                aToken,
              )
            ).status,
            409,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/coordinator/tasks/' + taskId + '/report',
                { checkStatus: 'rejected' },
                coordToken,
              )
            ).status,
            200,
          );
          const resubmitted = await call(
            'post',
            '/diagnostic-center/test-requests/' + requestId + '/report',
            { ...body, result: 'Corrected result' },
            aToken,
          );
          assert.equal(resubmitted.status, 201);
          assert.equal(resubmitted.body.reportId, reportId);
          assert.equal(await db.getRepository(DiagnosticReport).count(), 1);
          assert.equal(
            (
              await call(
                'patch',
                '/coordinator/tasks/' + taskId + '/report',
                { checkStatus: 'verified' },
                coordToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/coordinator/tasks/' + taskId + '/report/forward',
                undefined,
                coordToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/coordinator/tasks/' + taskId + '/report/forward',
                undefined,
                coordToken,
              )
            ).status,
            409,
          );
        },
      );
      await t.test(
        'password change and approval revocation invalidate existing sessions',
        async () => {
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/me/password',
                { oldPassword: 'Wrong@123', newPassword: 'NewTest@123' },
                aToken,
              )
            ).status,
            401,
          );
          assert.equal(
            (
              await call(
                'patch',
                '/diagnostic-center/me/password',
                { oldPassword: 'Test@12345', newPassword: 'NewTest@123' },
                aToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await call('get', '/diagnostic-center/me', undefined, aToken))
              .status,
            401,
          );
          const login = await call('post', '/auth/diagnostic-center/login', {
            email: centerBody('CENTESTA').email,
            password: 'NewTest@123',
          });
          assert.equal(login.status, 200);
          aToken = login.body.access_token;
          assert.equal(
            (
              await call(
                'patch',
                '/admins/diagnostic-centers/CENTESTA/verification',
                { status: 'rejected' },
                adminToken,
              )
            ).status,
            200,
          );
          assert.equal(
            (await call('get', '/diagnostic-center/me', undefined, aToken))
              .status,
            401,
          );
          assert.equal(
            (await call('get', '/diagnostic-centers', undefined, patientToken))
              .body.total,
            1,
          );
          assert.equal(
            (
              await call('post', '/auth/diagnostic-center/login', {
                email: centerBody('CENTESTA').email,
                password: 'NewTest@123',
              })
            ).status,
            401,
          );
        },
      );
      await t.test(
        'migration upgrades the old schema and preserves existing accounts',
        async () => {
          const runner = db.createQueryRunner();
          await runner.connect();
          try {
            await runner.dropTable('DIAGNOSTIC_BOOKING');
            await runner.dropTable('DIAGNOSTIC_TEST');
            await runner.dropColumn('DIAGNOSTIC_CENTER', 'approval_status');
            await runner.dropColumn('DIAGNOSTIC_CENTER', 'token_version');
            await runner.startTransaction();
            await new DiagnosticCenter1796500000000().up(runner);
            await runner.commitTransaction();
            assert.equal(await runner.hasTable('DIAGNOSTIC_BOOKING'), true);
            assert.equal(await runner.hasTable('DIAGNOSTIC_TEST'), true);
            const center = await db
              .getRepository(DiagnosticCenter)
              .findOneBy({ centerId: 'CENTESTA' });
            assert.equal(center.approvalStatus, 'pending');
            assert.equal(center.tokenVersion, 0);
            await new DiagnosticCenter1796500000000().up(runner);
          } finally {
            if (runner.isTransactionActive) await runner.rollbackTransaction();
            await runner.release();
          }
        },
      );
    } finally {
      await app.close();
    }
  },
);
