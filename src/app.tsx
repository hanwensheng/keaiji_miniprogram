import { PropsWithChildren } from 'react';
import { useDidShow, useLaunch } from '@tarojs/taro';
import { handleWeappConfirmReceiptShow } from '@/utils/order-confirm-receipt';

import './app.scss';
import './app.css';

function App({ children }: PropsWithChildren<any>) {
  useLaunch(() => {
    console.log('App launched.');
  });

  useDidShow((options) => {
    void handleWeappConfirmReceiptShow(options);
  });

  return <>{children}</>;
}

export default App;
