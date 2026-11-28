/* Iron Will app. Claude plans each workout in chat; this page shows it, logs every set and saves it
   to the lifter's account, where Claude reviews it. Inside Claude it also shows History and Summary. */
import './ui/skeleton';
import './styles.css';
import { Store } from './log/model';
import { installKeys, render, renderStatus } from './log/view';
import { installDelegation } from './ui/actions';
import { Account } from './log/account';
import { installPullRefresh } from './ui/pullRefresh';
import './ui/timer';

installDelegation();
Account.onChange = render;
installKeys();
installPullRefresh();
render();
void Store.init(render, renderStatus);
