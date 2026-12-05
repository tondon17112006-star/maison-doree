import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import { addToCart,useCart } from '../services/cart';
export function AddToCart({id,available}:{id:string;available:boolean}){const {user}=useSession(),cart=useCart(),[message,setMessage]=useState('');if(user&&user.roleCode!=='CUSTOMER')return null;const quantity=cart.find(i=>i.menuItemId===id)?.quantity??0;return <div className="cart-add"><button className="button button-outline" type="button" disabled={!available||quantity>=100} onClick={()=>{try{addToCart(id);setMessage('Đã thêm vào giỏ.');}catch{setMessage('Giỏ hàng đã đạt giới hạn.');}}}>{available?'Thêm vào giỏ':'Tạm hết món'}</button><span role="status">{message}{quantity>0&&` (${quantity} phần)`}</span>{quantity>0&&<Link to="/gio-hang">Xem giỏ hàng</Link>}</div>;}
