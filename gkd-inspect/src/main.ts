import { readConnectionLink } from './features/device-control/connectionLink';
import {
  installGlobalErrorHandlers,
  reportGlobalError,
} from './shared/services/globalError.ts';

readConnectionLink(new URL(location.href), history);
installGlobalErrorHandlers();

void import('./app/bootstrap.ts').catch((error: unknown) => {
  reportGlobalError(error, '应用启动');
});
