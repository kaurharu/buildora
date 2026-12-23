// The office's side of one conversation
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Conversation from './Conversation.jsx';

export default function ConversationPage() {
  const { id } = useParams();
  const [person, setPerson] = useState(null);
  return (
    <div className="screen narrow">
      <Link to="/messages" className="back-link">‹ Messages</Link>
      <h1>{person?.fullName ?? 'Conversation'}</h1>
      <Conversation key={id} staffId={id} office onPerson={setPerson} />
    </div>
  );
}
