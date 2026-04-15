// Debezium Connector Service
// Tự động đăng ký Debezium connector khi ứng dụng khởi động
// Connector giám sát bảng outbox của 3 database: booking_db, seat_db, payment_db

import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

interface ConnectorResponse {
  name: string;
  config: Record<string, string>;
}

@Injectable()
export class DebeziumConnectorService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DebeziumConnectorService.name);
  private readonly debeziumHost = process.env.DEBEZIUM_HOST || 'localhost:8083';
  private readonly connectorName =
    process.env.DEBEZIUM_CONNECTOR_NAME || 'outbox-connector';
  private readonly autoRegister =
    (process.env.DEBEZIUM_AUTO_REGISTER || 'true').toLowerCase() === 'true';

  async onApplicationBootstrap(): Promise<void> {
    if (!this.autoRegister) {
      this.logger.log('Skip đăng ký Debezium connector (DEBEZIUM_AUTO_REGISTER=false)');
      return;
    }

    try {
      await this.ensureConnector();
    } catch (error) {
      this.logger.error(
        `Lỗi Debezium connector: ${(error as Error).message}`,
      );
    }
  }

  private async ensureConnector(): Promise<void> {
    await this.waitForDebeziumReady();

    const existingConnectors = await this.fetchJson<string[]>(
      `${this.getBaseUrl()}/connectors`,
    );

    const connectorExists = existingConnectors.includes(this.connectorName);

    if (connectorExists) {
      await this.upsertConnectorConfig();
      await this.restartConnector();
      this.logger.log(`✅ Đã cập nhật và restart Debezium connector "${this.connectorName}"`);
      return;
    }

    if (existingConnectors.length > 0) {
      this.logger.log(
        `Debezium đã có connector (${existingConnectors.join(', ')})`,
      );
      return;
    }

    const payload: ConnectorResponse = {
      name: this.connectorName,
      config: this.buildConnectorConfig(),
    };

    const response = await fetch(`${this.getBaseUrl()}/connectors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        `Lỗi đăng ký connector: ${response.status}: ${responseText}`,
      );
    }

    this.logger.log(`✅ Đã tạo Debezium connector "${this.connectorName}" thành công`);
  }

  private buildConnectorConfig(): Record<string, string> {
    return {
      'connector.class': 'io.debezium.connector.mysql.MySqlConnector',
      'tasks.max': '1',
      'database.hostname': process.env.DEBEZIUM_DB_HOST || 'mysql',
      'database.port': process.env.DEBEZIUM_DB_PORT || '3306',
      'database.user': process.env.DEBEZIUM_DB_USER || 'root',
      'database.password': process.env.DEBEZIUM_DB_PASSWORD || '123456',
      'database.server.id': process.env.DEBEZIUM_DB_SERVER_ID || '1',
      'topic.prefix': process.env.DEBEZIUM_TOPIC_PREFIX || 'saga',
      // Giám sát 3 database saga
      'database.include.list': 'booking_db,seat_db,payment_db,movie_db',
      'table.include.list': 'booking_db.outbox,seat_db.outbox,payment_db.outbox,movie_db.outbox',
      'schema.history.internal.kafka.bootstrap.servers':
        process.env.DEBEZIUM_SCHEMA_HISTORY_BOOTSTRAP || 'kafka:9092',
      'schema.history.internal.kafka.topic':
        process.env.DEBEZIUM_SCHEMA_HISTORY_TOPIC || '_schema_history_saga',
      // Tránh dừng connector khi gặp DDL không parse được (VD: một số PROCEDURE/FUNCTION statements)
      'schema.history.internal.skip.unparseable.ddl': 'true',
      // Outbox Event Router transform
      transforms: 'outbox',
      'transforms.outbox.type': 'io.debezium.transforms.outbox.EventRouter',
      'transforms.outbox.table.expand.json.payload': 'true',
      'transforms.outbox.table.field.event.id': 'id',
      'transforms.outbox.table.field.event.key': 'aggregate_id',
      'transforms.outbox.table.field.event.type': 'event_type',
      'transforms.outbox.table.field.event.payload': 'payload',
      'transforms.outbox.table.fields.additional.placement':
        'event_type:header:eventType',
      'transforms.outbox.route.by.field': 'aggregate_type',
      'transforms.outbox.route.topic.replacement': '${routedByValue}.events',
      // Converters
      'key.converter': 'org.apache.kafka.connect.storage.StringConverter',
      'value.converter': 'org.apache.kafka.connect.json.JsonConverter',
      'value.converter.schemas.enable': 'false',
      'tombstones.on.delete': 'false',
      'include.schema.changes': 'false',
    };
  }

  private async waitForDebeziumReady(): Promise<void> {
    const maxRetries = 30;
    const retryDelayMs = 2000;

    for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
      try {
        const response = await fetch(this.getBaseUrl());
        if (response.ok) {
          this.logger.log('✅ Debezium sẵn sàng');
          return;
        }
      } catch {
        // Debezium chưa sẵn sàng, tiếp tục retry
      }

      if (attempt === maxRetries) {
        throw new Error('Debezium không sẵn sàng sau nhiều lần thử');
      }

      this.logger.warn(
        `⏳ Debezium chưa sẵn sàng (lần ${attempt}/${maxRetries}), thử lại sau ${retryDelayMs}ms`,
      );
      await this.sleep(retryDelayMs);
    }
  }

  private getBaseUrl(): string {
    if (this.debeziumHost.startsWith('http://') || this.debeziumHost.startsWith('https://')) {
      return this.debeziumHost;
    }
    return `http://${this.debeziumHost}`;
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const response = await fetch(url);
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gọi API thất bại (${response.status}): ${text}`);
    }
    return (await response.json()) as T;
  }

  private async upsertConnectorConfig(): Promise<void> {
    const response = await fetch(
      `${this.getBaseUrl()}/connectors/${this.connectorName}/config`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.buildConnectorConfig()),
      },
    );

    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        `Lỗi cập nhật connector config: ${response.status}: ${responseText}`,
      );
    }
  }

  private async restartConnector(): Promise<void> {
    const response = await fetch(
      `${this.getBaseUrl()}/connectors/${this.connectorName}/restart`,
      { method: 'POST' },
    );

    if (!response.ok && response.status !== 204 && response.status !== 202) {
      const responseText = await response.text();
      throw new Error(
        `Lỗi restart connector: ${response.status}: ${responseText}`,
      );
    }
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
