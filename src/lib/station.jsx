import 'server-only';
import {requirePageRole} from './session.js';
import {hasRole} from '../../server/auth.js';
import {listProjects,listUsers,listVideos} from '../../server/resources.js';
import PortalClient from '../components/PortalClient.jsx';

export async function stationPage(section,minimum='user') {
  const user=await requirePageRole(minimum);
  const [initialVideos,initialProjects,initialUsers]=await Promise.all([
    listVideos(user),
    hasRole(user,'member') ? listProjects(user) : [],
    section==='users' ? listUsers(user) : []
  ]);
  return <PortalClient key={section} user={user} section={section} initialVideos={initialVideos} initialProjects={initialProjects} initialUsers={initialUsers}/>;
}
