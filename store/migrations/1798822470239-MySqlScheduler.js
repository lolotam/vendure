'use strict';

class MySqlScheduler1798822470239 {
    async up(queryRunner) {
        await queryRunner.query(`
            CREATE TABLE \`scheduled_task_record\` (
                \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                \`taskId\` varchar(255) NOT NULL,
                \`enabled\` tinyint NOT NULL DEFAULT 1,
                \`lockedAt\` datetime(3) NULL,
                \`lastExecutedAt\` datetime(3) NULL,
                \`manuallyTriggeredAt\` datetime(3) NULL,
                \`lastResult\` json NULL,
                \`id\` int NOT NULL AUTO_INCREMENT,
                UNIQUE INDEX \`IDX_661876d97056cad9fd37eaa877\` (\`taskId\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE=InnoDB
        `);
    }

    async down(queryRunner) {
        await queryRunner.query('DROP TABLE `scheduled_task_record`');
    }
}

module.exports = { MySqlScheduler1798822470239 };
