
## 1.0.0

- First release. The field names and Avro types are copied from `hmpps-audit-api`
- Each field also has `doc`, and `maxLength` matching the hmpps-audit-api database columns. Avro and Parquet ignore 
  these keys. The tests enforce them.
- `pattern` on `what` (upper case words separated by underscores) and on `operationId` and `correlationId` (UUID).
- `allowedValues` on `subjectType`, the seven subject types.
- `errorMessages` on each field, with the full message for each rule.
