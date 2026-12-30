#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/var/backups/hrms"
DATE=$(date +"%Y-%m-%d_%H-%M")
mkdir -p "$BACKUP_DIR"

# 1. نسخ احتياطي مضغوط لقاعدة البيانات من حاوية PostgreSQL
docker exec hrms-db-1 pg_dump -U hrms hrms | gzip > "$BACKUP_DIR/db_${DATE}.sql.gz"

# 2. نسخ احتياطي لمجلد المرفقات والوثائق
tar -czf "$BACKUP_DIR/uploads_${DATE}.tar.gz" -C /opt/hrms/backend uploads

# 3. حذف النسخ الأقدم من 14 يوماً تلقائياً
find "$BACKUP_DIR" -type f -mtime +14 -delete
