import { MigrationInterface, QueryRunner, Table, TableColumn } from 'typeorm';

export class DiagnosticCenter1796500000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    if (
      !(await queryRunner.hasTable('DIAGNOSTIC_CENTER')) ||
      !(await queryRunner.hasTable('TEST_REQUEST'))
    ) {
      throw new Error(
        'The existing MediConnect schema must be installed first',
      );
    }
    if (
      !(await queryRunner.hasColumn('DIAGNOSTIC_CENTER', 'approval_status'))
    ) {
      await queryRunner.addColumn(
        'DIAGNOSTIC_CENTER',
        new TableColumn({
          name: 'approval_status',
          type: 'varchar',
          length: '20',
          default: "'pending'",
        }),
      );
    }
    if (!(await queryRunner.hasColumn('DIAGNOSTIC_CENTER', 'token_version'))) {
      await queryRunner.addColumn(
        'DIAGNOSTIC_CENTER',
        new TableColumn({ name: 'token_version', type: 'int', default: '0' }),
      );
    }
    if (!(await queryRunner.hasTable('DIAGNOSTIC_TEST'))) {
      await queryRunner.createTable(
        new Table({
          name: 'DIAGNOSTIC_TEST',
          columns: [
            {
              name: 'test_id',
              type: 'uuid',
              isPrimary: true,
              isGenerated: true,
              generationStrategy: 'uuid',
              default: 'gen_random_uuid()',
            },
            { name: 'center_id', type: 'varchar', length: '10' },
            { name: 'name', type: 'varchar', length: '200' },
            {
              name: 'description',
              type: 'varchar',
              length: '2000',
              isNullable: true,
            },
            { name: 'price', type: 'decimal', precision: 10, scale: 2 },
            { name: 'is_active', type: 'boolean', default: 'true' },
            { name: 'created_at', type: 'timestamptz', default: 'now()' },
            { name: 'updated_at', type: 'timestamptz', default: 'now()' },
          ],
          foreignKeys: [
            {
              columnNames: ['center_id'],
              referencedTableName: 'DIAGNOSTIC_CENTER',
              referencedColumnNames: ['center_id'],
              onDelete: 'RESTRICT',
            },
          ],
        }),
      );
    }
    if (!(await queryRunner.hasTable('DIAGNOSTIC_BOOKING'))) {
      await queryRunner.createTable(
        new Table({
          name: 'DIAGNOSTIC_BOOKING',
          columns: [
            {
              name: 'booking_id',
              type: 'uuid',
              isPrimary: true,
              isGenerated: true,
              generationStrategy: 'uuid',
              default: 'gen_random_uuid()',
            },
            { name: 'request_id', type: 'int', isUnique: true },
            { name: 'center_id', type: 'varchar', length: '10' },
            { name: 'test_id', type: 'uuid' },
            { name: 'scheduled_at', type: 'timestamptz' },
            {
              name: 'status',
              type: 'varchar',
              length: '20',
              default: "'scheduled'",
            },
            { name: 'created_at', type: 'timestamptz', default: 'now()' },
            { name: 'updated_at', type: 'timestamptz', default: 'now()' },
          ],
          foreignKeys: [
            {
              columnNames: ['request_id'],
              referencedTableName: 'TEST_REQUEST',
              referencedColumnNames: ['request_id'],
              onDelete: 'RESTRICT',
            },
            {
              columnNames: ['center_id'],
              referencedTableName: 'DIAGNOSTIC_CENTER',
              referencedColumnNames: ['center_id'],
              onDelete: 'RESTRICT',
            },
            {
              columnNames: ['test_id'],
              referencedTableName: 'DIAGNOSTIC_TEST',
              referencedColumnNames: ['test_id'],
              onDelete: 'RESTRICT',
            },
          ],
        }),
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('DIAGNOSTIC_BOOKING');
    await queryRunner.dropTable('DIAGNOSTIC_TEST');
    await queryRunner.dropColumn('DIAGNOSTIC_CENTER', 'token_version');
    await queryRunner.dropColumn('DIAGNOSTIC_CENTER', 'approval_status');
  }
}
