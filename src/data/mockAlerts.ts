import { AppAlert } from '../types';
import { todayAt } from './constants';
import { CONTACT_IDS } from './mockContacts';

export const mockAlerts: AppAlert[] = [
  {
    id: 'alert-1',
    type: 'new_order',
    name: 'Northfield Quarries',
    description: '2 Plant Operators · Mon',
    timestamp: todayAt(12, 3),
    relatedContactId: CONTACT_IDS.aBrown,
  },
  {
    id: 'alert-2',
    type: 'new_booking',
    name: 'Lothian Groundworks',
    description: 'Labourer · Mon–Fri',
    timestamp: todayAt(11, 40),
    relatedContactId: CONTACT_IDS.mReid,
  },
  {
    id: 'alert-3',
    type: 'new_enquiry',
    name: 'Kelso Aggregates',
    description: 'Temp drivers',
    timestamp: todayAt(10, 15),
    relatedContactId: CONTACT_IDS.aShah,
  },
  {
    id: 'alert-4',
    type: 'tob_request',
    name: 'East Mains Haulage',
    description: 'Temp terms requested',
    timestamp: todayAt(9, 52),
    relatedContactId: CONTACT_IDS.aBrown,
  },
  {
    id: 'alert-5',
    type: 'rates_quote_request',
    name: 'Dunedin Civils',
    description: 'HGV Class 1 · quote requested',
    timestamp: todayAt(9, 20),
    relatedContactId: CONTACT_IDS.mReid,
  },
];
