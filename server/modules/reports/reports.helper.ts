export { clientAuditContext } from '../../core/helpers';
import { shortCode } from '../../core/helpers';

export function newReportId(): string {
  return shortCode('RPT');
}
