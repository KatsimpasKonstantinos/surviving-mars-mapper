import { Link } from 'react-router';
import './NotFound.css';
import { useTranslate } from '../i18n';
import PageWrapper from '../components/PageWrapper';

function NotFound() {
  const t = useTranslate();
  return (
    <PageWrapper>
      <div className="not-found">
        <h1>404</h1>
        <p>{t('This sector has not been scanned yet.')}</p>
        <Link className="btn" to="/">
          {t('Back to the map')}
        </Link>
      </div>
    </PageWrapper>
  );
}

export default NotFound;
